import { appOrigin, connectClaimLink } from "../lib/site-address";
import { emailSender, mailConfigFromEnvironment } from "./email";
import { message } from "../i18n/messages";
import type { InvitationSender } from "./connect-invitations";
// Intentionally not an environment toggle. A separate activation change/review is required.
export const CONNECT_INVITATION_LIVE_DELIVERY = false;
export const sendRealInvitation:InvitationSender=async mail=>{
 if(!CONNECT_INVITATION_LIVE_DELIVERY)throw new Error("CONNECT_DELIVERY_DISABLED");
 if(!appOrigin().startsWith("https:"))throw new Error("INVALID_DELIVERY_ORIGIN");
 const url=connectClaimLink(mail.token);
 // Same provider-neutral sender and EMAIL_PROVIDER setting as sign-in mail; idempotency and abort pass through.
 try{await emailSender(mailConfigFromEnvironment()).send({to:mail.to,subject:message("Invitations.emailSubject"),
  text:message("Invitations.emailBody",{url}),idempotencyKey:mail.idempotencyKey,signal:mail.signal});}
 catch{throw new Error("CONNECT_DELIVERY_FAILED");}
};
