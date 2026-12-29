const crypto = require("crypto");
const readline = require("readline");
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const scryptOptions = {
  N: 16384,
  r: 8,
  p: 1,
  maxmem: 64 * 1024 * 1024,
};

const question = (interface, prompt) =>
  new Promise((resolve) => interface.question(prompt, resolve));

// Read the password without echoing typed characters to the terminal.
const readHidden = (prompt) =>
  new Promise((resolve, reject) => {
    const input = process.stdin;

    if (!input.isTTY || typeof input.setRawMode !== "function") {
      reject(new Error("Run this script from an interactive terminal."));
      return;
    }

    let value = "";
    const cleanup = () => {
      input.removeListener("data", onData);
      input.setRawMode(false);
      input.pause();
      process.stdout.write("\n");
    };

    const onData = (chunk) => {
      const key = chunk.toString("utf8");

      if (key === "\u0003" || key === "\u0004") {
        cleanup();
        reject(new Error("Password entry canceled."));
      } else if (key === "\r" || key === "\n") {
        cleanup();
        resolve(value);
      } else if (key === "\u007f" || key === "\b") {
        value = value.slice(0, -1);
      } else if (!/[\u0000-\u001f]/.test(key)) {
        value += key;
      }
    };

    process.stdout.write(prompt);
    input.setRawMode(true);
    input.resume();
    input.on("data", onData);
  });

const hashPassword = (password) => {
  const salt = crypto.randomBytes(16);

  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, scryptOptions, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(
        `scrypt$${scryptOptions.N}$${scryptOptions.r}$${scryptOptions.p}$${salt.toString(
          "hex"
        )}$${derivedKey.toString("hex")}`
      );
    });
  });
};

const createAdmin = async () => {
  const prompts = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const name = (await question(prompts, "Admin name: ")).trim();
  const email = (await question(prompts, "Admin email: ")).trim().toLowerCase();
  prompts.close();

  if (!name || !email) {
    throw new Error("Name and email are required.");
  }
  if (!EMAIL_PATTERN.test(email)) {
    throw new Error("Enter a valid email address.");
  }

  const password = await readHidden("Password (input hidden): ");
  const confirmation = await readHidden("Confirm password (input hidden): ");

  if (password.length < 12) {
    throw new Error("Choose a password with at least 12 characters.");
  }
  if (password !== confirmation) {
    throw new Error("The passwords do not match.");
  }

  await connectDB();

  try {
    await User.createIndexes();

    if (await User.exists({ email })) {
      throw new Error("An account with that email already exists.");
    }

    try {
      await User.create({
        name,
        email,
        password: await hashPassword(password),
        role: "admin",
      });
    } catch (error) {
      if (error.code === 11000) {
        throw new Error("An account with that email already exists.");
      }
      throw error;
    }

    console.log("Admin account created successfully.");
  } finally {
    await mongoose.disconnect();
  }
};

createAdmin().catch((error) => {
  const safeMessages = new Set([
    "Run this script from an interactive terminal.",
    "Password entry canceled.",
    "Name and email are required.",
    "Enter a valid email address.",
    "Choose a password with at least 12 characters.",
    "The passwords do not match.",
    "An account with that email already exists.",
  ]);
  const message =
    error && safeMessages.has(error.message)
      ? error.message
      : "Unexpected setup or database error. Sensitive details were withheld.";
  console.error(`Admin account setup failed: ${message}`);
  process.exitCode = 1;
});
