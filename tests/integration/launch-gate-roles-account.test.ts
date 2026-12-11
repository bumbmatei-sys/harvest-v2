import { accountCases } from "../helpers/role-matrix/account";
import { runRoleMatrix } from "../helpers/role-matrix/run";

runRoleMatrix(accountCases, async ({ people }) => people);
