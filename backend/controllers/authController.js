const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SALT_ROUNDS = 12;
const BCRYPT_HASH_PATTERN = /^\$2[aby]\$12\$[./A-Za-z0-9]{53}$/;
const SCRYPT_MAX_MEMORY = 64 * 1024 * 1024;
const SCRYPT_MAX_N = 32768;
const SCRYPT_MAX_R = 8;
const SCRYPT_MAX_P = 4;

const parseScryptHash = (storedHash) => {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") {
    return null;
  }

  const [, nText, rText, pText, saltHex, keyHex] = parts;
  if (
    !/^\d+$/.test(nText) ||
    !/^\d+$/.test(rText) ||
    !/^\d+$/.test(pText) ||
    !/^[a-f\d]{32}$/i.test(saltHex) ||
    !/^[a-f\d]{128}$/i.test(keyHex)
  ) {
    return null;
  }

  const N = Number(nText);
  const r = Number(rText);
  const p = Number(pText);
  const requiredMemory = 128 * N * r + 128 * r * p + 256 * r;

  if (
    !Number.isSafeInteger(N) ||
    !Number.isSafeInteger(r) ||
    !Number.isSafeInteger(p) ||
    N < 16384 ||
    N > SCRYPT_MAX_N ||
    (N & (N - 1)) !== 0 ||
    r < 1 ||
    r > SCRYPT_MAX_R ||
    p < 1 ||
    p > SCRYPT_MAX_P ||
    requiredMemory > SCRYPT_MAX_MEMORY
  ) {
    return null;
  }

  return {
    N,
    r,
    p,
    salt: Buffer.from(saltHex, "hex"),
    derivedKey: Buffer.from(keyHex, "hex"),
  };
};

const deriveScryptKey = (password, salt, keyLength, options) =>
  new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keyLength, options, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derivedKey);
    });
  });

const verifyPassword = async (password, storedHash) => {
  if (typeof storedHash !== "string") {
    return false;
  }

  if (BCRYPT_HASH_PATTERN.test(storedHash)) {
    try {
      return await bcrypt.compare(password, storedHash);
    } catch {
      return false;
    }
  }

  if (!storedHash.startsWith("scrypt$")) {
    return false;
  }

  const parsedHash = parseScryptHash(storedHash);
  if (!parsedHash) {
    return false;
  }

  const actualKey = await deriveScryptKey(
    password,
    parsedHash.salt,
    parsedHash.derivedKey.length,
    {
      N: parsedHash.N,
      r: parsedHash.r,
      p: parsedHash.p,
      maxmem: SCRYPT_MAX_MEMORY,
    }
  );

  return crypto.timingSafeEqual(actualKey, parsedHash.derivedKey);
};

const registerUser = async (req, res) => {
  const { name, email, password } = req.body || {};

  if (
    typeof name !== "string" ||
    typeof email !== "string" ||
    typeof password !== "string" ||
    !name.trim() ||
    !email.trim() ||
    !password
  ) {
    return res.status(400).json({
      message: "Name, email, and password are required.",
    });
  }

  const normalizedName = name.trim();
  const normalizedEmail = email.trim().toLowerCase();

  if (!EMAIL_PATTERN.test(normalizedEmail)) {
    return res.status(400).json({ message: "Enter a valid email address." });
  }

  if (password.length < 8) {
    return res
      .status(400)
      .json({ message: "Password must be at least 8 characters long." });
  }

  try {
    const existingUser = await User.exists({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({ message: "An account with that email already exists." });
    }

    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
    // Do not accept a role from the request; the model defaults new users to customer.
    const user = await User.create({
      name: normalizedName,
      email: normalizedEmail,
      password: hashedPassword,
    });

    return res.status(201).json({
      message: "Registration successful.",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({ message: "An account with that email already exists." });
    }

    console.error("User registration failed:", error);
    return res.status(500).json({ message: "Unable to complete registration right now." });
  }
};

const loginUser = async (req, res) => {
  const { email, password } = req.body || {};

  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    !email.trim() ||
    !password
  ) {
    return res.status(400).json({
      message: "Email and password are required.",
    });
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (typeof jwtSecret !== "string" || jwtSecret.length < 32) {
    console.error("Login unavailable: JWT_SECRET is missing or too short.");
    return res.status(500).json({ message: "Login is temporarily unavailable." });
  }

  const normalizedEmail = email.trim().toLowerCase();

  try {
    const user = await User.findOne({ email: normalizedEmail }).select("+password");
    if (!user || !(await verifyPassword(password, user.password))) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    const token = jwt.sign(
      { userId: user._id.toString(), role: user.role },
      jwtSecret,
      { expiresIn: "1d", algorithm: "HS256" }
    );

    return res.status(200).json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("User login failed:", error.message);
    return res.status(500).json({ message: "Unable to complete login right now." });
  }
};

module.exports = { registerUser, loginUser, verifyPassword };
