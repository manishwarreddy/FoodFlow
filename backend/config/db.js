const dns = require("dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);

const mongoose = require("mongoose");
const { loadEnv } = require("./loadEnv");

// Load environment variables from .env unless Node was launched with --env-file.
loadEnv();

// Asynchronously connect to MongoDB using the URI in environment variables
const connectDB = async () => {
  const mongoURI = process.env.MONGODB_URI;

  // Fail fast with a clear message if the connection string is missing
  if (!mongoURI) {
    console.error("MongoDB connection error: MONGODB_URI is not defined in environment variables.");
    process.exit(1);
  }

  try {
    await mongoose.connect(mongoURI);
    console.log("MongoDB connected successfully");
  } catch (error) {
    console.error(
      "MongoDB connection failed. Check the database configuration and network access; sensitive details were withheld."
    );
    process.exit(1);
  }
};

module.exports = connectDB;
