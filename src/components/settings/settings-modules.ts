/** Module setup as in the Settings reference: every module with its rows, in its order. A row's second entry is what exists behind it: a page ("nav:<entry>"), the inbox settings ("inbox") or another Settings screen ("open:<key>"); without one it is Coming soon. */
import { CalendarDays, DollarSign, FileText, Folder, Globe, GraduationCap, Handshake, Inbox, Mail, MessageCircle, MessagesSquare, Network, Receipt, Send, ShoppingBag, Users, type LucideIcon } from "lucide-react";

export type ModuleRow = readonly [id: string, target?: string];
export type SettingsModule = { id: string; icon: LucideIcon; rows: readonly ModuleRow[]; /** A second group under the preferences (its heading and rows). */ more?: readonly [group: string, rows: readonly ModuleRow[]] };
export const settingsModules: readonly SettingsModule[] = [
  { id: "crm", icon: Users, rows: [["customFields", "nav:crmFields"], ["pipelines", "nav:pipelineSettings"], ["organizations", "nav:companies"], ["duplicates"], ["visibility"]] },
  { id: "projects", icon: Folder, rows: [["projectType"], ["projectStatuses"], ["taskView"], ["projectBudget"], ["projectTemplates"]] },
  { id: "finance", icon: DollarSign, rows: [["currency"], ["fiscalYear"], ["expenseCategories"], ["incomeCategories"], ["expenseReceipts"]], more: ["more", [["financialPreferences", "open:help/soon/finance"]]] },
  { id: "giving", icon: Receipt, rows: [["receiptFooter", "nav:receiptSettings"], ["defaultFund"], ["givingGoal"], ["recurringGifts"], ["bankTransfer", "nav:waysToGive"], ["onlineGiving", "nav:waysToGive"]], more: ["payments", [["paymentConnections", "open:help/soon/payments"]]] },
  { id: "events", icon: CalendarDays, rows: [["registration"], ["reminder"], ["guestRegistration"], ["calendarIntegration"]] },
  { id: "communities", icon: MessagesSquare, rows: [["communityAccess"], ["memberPosts"], ["postApproval"], ["memberDirectory"], ["moderationAlerts"]] },
  { id: "courses", icon: GraduationCap, rows: [["enrollment"], ["courseAccess"], ["certificates"], ["lessonComments"]] },
  { id: "store", icon: ShoppingBag, rows: [["checkoutCurrency"], ["guestCheckout"], ["digitalDelivery"], ["refundInstructions"], ["receiptEmails"]] },
  { id: "social", icon: Inbox, rows: [["openingTime", "inbox"], ["closingTime", "inbox"], ["assignment"], ["awayReply", "inbox"], ["awayMessage", "inbox"]] },
  { id: "publishing", icon: Send, rows: [["postingDays", "schedules"], ["postingTime", "schedules"], ["socialApproval", "nav:socialAccounts"], ["teamDrafts"], ["postingZone"]], more: ["accounts", [["socialConnections", "open:connections"]]] },
  { id: "newsletter", icon: Mail, rows: [["senderName", "nav:newsletterSender"], ["senderAddress", "nav:newsletterSender"], ["sendingDomain", "nav:newsletterSender"], ["mailingAddress", "nav:newsletterSender"], ["trackClicks", "nav:newsletterSender"], ["trackOpens"]] },
  { id: "connect", icon: Network, rows: [["connectionRequests"], ["welcome"], ["welcomeMessage"], ["assignFollowups"]] },
  { id: "chat", icon: MessageCircle, rows: [["membersSend"], ["attachments"], ["chatModeration"], ["newChannels"]] },
  { id: "volunteers", icon: Handshake, rows: [["volunteerApproval"], ["availabilityReminders"], ["assignmentReminders"]] },
  { id: "files", icon: FileText, rows: [["defaultSharing"], ["downloads"], ["storageAlerts"], ["alertThreshold"]] },
  { id: "website", icon: Globe, rows: [["siteTitle"], ["searchDescription"], ["searchIndexing"], ["customDomain"], ["harvestBranding"]], more: ["identity", [["publicIdentity", "open:ministry/public"], ["branding", "open:ministry/branding"]]] },
];
