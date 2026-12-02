const nodemailer = require("nodemailer");

function isSmtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS
  );
}

function createTransporter() {
  const port = Number(process.env.SMTP_PORT) || 587;
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE === "true"
      : port === 465;

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST.trim(),
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER.trim(),
      pass: process.env.SMTP_PASS.replace(/\s+/g, ""),
    },
  });
}

async function sendPasswordResetEmail({ to, resetUrl, expiresInMinutes }) {
  if (!isSmtpConfigured()) {
    if (process.env.NODE_ENV !== "production") {
      console.log(
        `[Password Reset] ${to} -> ${resetUrl} (expires in ${expiresInMinutes} min)`
      );
    }
    return { delivered: false, mode: "console" };
  }

  const transporter = createTransporter();
  const from = process.env.SMTP_FROM || `"Queu Campus Cafeteria" <${process.env.SMTP_USER}>`;

  await transporter.sendMail({
    from,
    to,
    subject: "Reset your Queu Campus Cafeteria password",
    text: [
      "You requested a password reset for your Queu Campus Cafeteria account.",
      "",
      `Reset your password using this one-time link (valid for ${expiresInMinutes} minutes):`,
      resetUrl,
      "",
      "If you did not request this, you can safely ignore this email.",
    ].join("\n"),
    html: `
      <div style="font-family: 'Open Sans', Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #18171c;">
        <h2 style="margin: 0 0 8px; color: #a51c30;">Queu Campus Cafeteria</h2>
        <p style="margin: 0 0 16px; color: #52525b; font-size: 14px;">Password Reset Request</p>
        <p style="margin: 0 0 20px; font-size: 15px; line-height: 1.6;">
          Click the button below to set a new password for your account. This one-time link expires in
          <strong>${expiresInMinutes} minutes</strong>.
        </p>
        <p style="margin: 0 0 24px;">
          <a href="${resetUrl}" style="display: inline-block; padding: 12px 24px; border-radius: 999px; background: #a51c30; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px;">
            Reset Password
          </a>
        </p>
        <p style="margin: 0 0 8px; font-size: 12px; color: #71717a;">
          Or copy and paste this link into your browser:
        </p>
        <p style="margin: 0 0 20px; font-size: 12px; word-break: break-all; color: #a51c30;">
          ${resetUrl}
        </p>
        <p style="margin: 0; font-size: 12px; color: #71717a;">
          If you did not request a password reset, you can safely ignore this email.
        </p>
      </div>
    `,
  });

  return { delivered: true, mode: "smtp" };
}

module.exports = {
  isSmtpConfigured,
  sendPasswordResetEmail,
};
