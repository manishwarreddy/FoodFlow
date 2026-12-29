const { Readable } = require("stream");

const escapeCsvField = (value) => {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[\s\p{Cc}\p{Cf}]*[=+\-@]/u.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
};

const serializeCsvRow = (values) => `${values.map(escapeCsvField).join(",")}\r\n`;

const createCsvStream = (headers, cursor, mapRow) =>
  Readable.from(
    (async function* () {
      yield serializeCsvRow(headers);
      for await (const document of cursor) {
        yield serializeCsvRow(mapRow(document));
      }
    })()
  );

module.exports = { createCsvStream, escapeCsvField, serializeCsvRow };
