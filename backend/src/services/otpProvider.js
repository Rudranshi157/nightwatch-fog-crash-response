// OTP SMS provider abstraction.
// Real India SMS delivery requires an approved provider / AWS SNS DLT registration
// (OTP_PROVIDER=sns + SNS_DLT_ENTITY_ID + SNS_DLT_TEMPLATE_ID + SNS_SENDER_ID).
// Never pretends an OTP was sent when no provider is configured.
const cfg = require("../config");

let customProvider = null;

async function sendViaSns(phoneNumber, otp) {
  const entityId = process.env.SNS_DLT_ENTITY_ID || "";
  const templateId = process.env.SNS_DLT_TEMPLATE_ID || "";
  const senderId = process.env.SNS_SENDER_ID || "";
  if (!entityId || !templateId || !senderId) {
    return {
      ok: false,
      configured: false,
      error: "AWS SNS India DLT credentials (SNS_DLT_ENTITY_ID, SNS_DLT_TEMPLATE_ID, SNS_SENDER_ID) are not configured",
    };
  }
  const { SNSClient, PublishCommand } = require("@aws-sdk/client-sns");
  const sns = new SNSClient({ region: cfg.region });
  const msg = `Your NightWatch verification code is ${otp}. Valid for 5 minutes.`;
  const r = await sns.send(new PublishCommand({
    PhoneNumber: phoneNumber,
    Message: msg,
    MessageAttributes: {
      "AWS.SNS.SMS.SenderID": { DataType: "String", StringValue: senderId },
      "AWS.SNS.SMS.SMSType": { DataType: "String", StringValue: "Transactional" },
      "AWS.MM.SMS.EntityId": { DataType: "String", StringValue: entityId },
      "AWS.MM.SMS.TemplateId": { DataType: "String", StringValue: templateId },
    },
  }));
  return { ok: true, configured: true, messageId: r.MessageId };
}

async function sendOtp(phoneNumber, otp) {
  if (customProvider) return customProvider.sendOtp(phoneNumber, otp);

  if (cfg.otpProvider === "dev") {
    if (process.env.NODE_ENV === "production" || process.env.STORAGE === "dynamo" || cfg.storage === "dynamo") {
      return { ok: false, configured: false, error: "dev OTP provider is disabled in production" };
    }
    console.log(`[OTP-SIMULATOR] Phone: ${phoneNumber} | OTP: ${otp}`);
    return { ok: true, configured: true, provider: "dev" };
  }

  if (cfg.otpProvider === "sns") {
    try {
      return await sendViaSns(phoneNumber, otp);
    } catch (e) {
      return { ok: false, configured: true, error: e.message };
    }
  }

  return {
    ok: false,
    configured: false,
    error: "SMS OTP provider is not configured (set OTP_PROVIDER=sns with DLT credentials or OTP_PROVIDER=dev in local dev)",
  };
}

module.exports = {
  sendOtp,
  _setProvider(p) { customProvider = p; },
};
