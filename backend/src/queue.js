// Report queue. AWS: SQS FIFO (one message group = strictly ordered, one at a time).
// Local: an in-process serial promise chain, so dev and tests behave the same way.
const cfg = require("./config");

let chain = Promise.resolve();
let sqs, cmds;

async function enqueue(reportId) {
  if (cfg.queueUrl) {
    if (!sqs) {
      cmds = require("@aws-sdk/client-sqs");
      sqs = new cmds.SQSClient({ region: cfg.region });
    }
    await sqs.send(new cmds.SendMessageCommand({
      QueueUrl: cfg.queueUrl,
      MessageBody: JSON.stringify({ reportId }),
      MessageGroupId: "highway",
      MessageDeduplicationId: reportId,
    }));
    return;
  }
  const { processBatch } = require("./services/pipeline");
  chain = chain.then(() => processBatch([reportId])).catch((e) => console.error("local queue error", e));
}

const drain = () => chain; // tests: await queue.drain()

module.exports = { enqueue, drain };
