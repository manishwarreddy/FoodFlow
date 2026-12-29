const dotenv = require("dotenv");

let envLoaded = false;

const hasNodeEnvFileFlag = (execArgv = process.execArgv) =>
  Array.isArray(execArgv) &&
  execArgv.some(
    (arg) =>
      arg === "--env-file" ||
      arg.startsWith("--env-file=") ||
      arg === "--env-file-if-exists" ||
      arg.startsWith("--env-file-if-exists=")
  );

// Load .env only when Node was not launched with --env-file / --env-file-if-exists.
const loadEnv = () => {
  if (envLoaded || hasNodeEnvFileFlag()) {
    return false;
  }
  envLoaded = true;
  dotenv.config();
  return true;
};

module.exports = { loadEnv, hasNodeEnvFileFlag };
