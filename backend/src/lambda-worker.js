// SQS FIFO trigger. Returns partial-batch failures so only unprocessed reports are retried.
const { processBatch } = require("./services/pipeline");

exports.handler = async (event) => {
  const ids = event.Records.map((r) => JSON.parse(r.body).reportId);
  const { failedFrom } = await processBatch(ids);
  if (failedFrom == null) return { batchItemFailures: [] };
  return { batchItemFailures: event.Records.slice(failedFrom).map((r) => ({ itemIdentifier: r.messageId })) };
};
