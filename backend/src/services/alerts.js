// Amazon SNS publisher. Locally (no topic ARNs) it records messages instead of sending.
const cfg = require("../config");

const sent = []; // local/test only
let sns, cmds;
function client() {
  if (!sns) {
    cmds = require("@aws-sdk/client-sns");
    sns = new cmds.SNSClient({ region: cfg.region });
  }
  return { sns, cmds };
}

async function sendOne(topic, message, subject) {
  const arn = cfg.topics[topic];
  if (!arn) {
    sent.push({ topic, message });
    console.log(`[SNS:${topic}] ${message}`);
    return { topic, ok: true, messageId: `local-${sent.length}` };
  }
  try {
    const { sns, cmds } = client();
    const r = await sns.send(new cmds.PublishCommand({ TopicArn: arn, Message: message, Subject: subject.slice(0, 99) }));
    return { topic, ok: true, messageId: r.MessageId };
  } catch (e) {
    return { topic, ok: false, error: e.message };
  }
}

// messages: [{ topic, message, subject }] -> results (never throws; failures are reported per topic)
async function sendAll(messages) {
  return Promise.all(messages.map((m) => sendOne(m.topic, m.message, m.subject)));
}

module.exports = { sendAll, _sent: sent };
