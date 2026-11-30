import { redirect, type ActionFunctionArgs } from "@remix-run/node";
import { logout } from "~/utils/session.server";

// Uscita: solo con POST (un link GET non deve poter disconnettere l'utente)
export const action = ({ request }: ActionFunctionArgs) => logout(request, "/");

export const loader = () => redirect("/");
