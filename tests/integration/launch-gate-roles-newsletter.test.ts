import { runRoleMatrix } from "../helpers/role-matrix/run";
import { newsletterCases, seedNewsletter } from "../helpers/role-matrix/newsletter";

runRoleMatrix(newsletterCases, seedNewsletter, [{
  label: "collaborator with Newsletter and CRM manage",
  user: "matrix-newsletter-and-crm",
  area: "newsletter",
  level: "manage",
  extraGrants: { crm: "manage" },
}]);
