import { json, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Form, Link, useActionData, useLoaderData, useNavigation, useSearchParams } from "@remix-run/react";
import clsx from "clsx";
import { Loader2, UserPlus } from "lucide-react";
import AuthShell from "~/components/auth/AuthShell";
import Field, { FormError } from "~/components/auth/Field";
import { primaryButtonClass } from "~/components/detail/DetailActions";
import { apiFetch, readErrors, type FieldErrors } from "~/utils/lcApi.server";
import { getBackdropPosters } from "~/utils/posters.server";
import { createUserSession, getUser, safeRedirect } from "~/utils/session.server";

export const meta: MetaFunction = () => [
  { title: "Registrati | Filasette" },
  { name: "description", content: "Crea il tuo account Filasette." },
  { name: "robots", content: "noindex" },
];

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  if (await getUser(request)) throw redirect(safeRedirect(url.searchParams.get("redirectTo")));
  return json({ posters: await getBackdropPosters() });
}

type ActionData = { fields?: FieldErrors; message?: string; values?: { username: string; email: string } };

export async function action({ request }: ActionFunctionArgs) {
  const form = await request.formData();
  const username = String(form.get("username") ?? "").trim();
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const redirectTo = safeRedirect(form.get("redirectTo"));
  const values = { username, email };

  if (password !== confirm) {
    return json<ActionData>({ fields: { confirm: ["Le password non coincidono."] }, values }, { status: 400 });
  }

  let response: Response;
  try {
    response = await apiFetch("auth/register/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, email, password }),
    });
  } catch {
    return json<ActionData>({ message: "Il server non risponde: riprova tra poco.", values }, { status: 502 });
  }

  if (response.status === 201) {
    const { token } = (await response.json()) as { token: string };
    return createUserSession(request, token, redirectTo);
  }
  const { fields, message } = await readErrors(response);
  return json<ActionData>({ fields, message: Object.keys(fields).length ? undefined : message, values }, { status: 400 });
}

export default function RegisterPage() {
  const { posters } = useLoaderData<typeof loader>();
  const data = useActionData<typeof action>();
  const [params] = useSearchParams();
  const navigation = useNavigation();
  const submitting = navigation.state !== "idle" && navigation.formAction?.startsWith("/registrati");
  const redirectTo = params.get("redirectTo") ?? "/";

  return (
    <AuthShell
      posters={posters}
      title="Crea il tuo account"
      subtitle="Bastano pochi secondi: preferiti, cronologia e consigli su misura."
      footer={
        <>
          Hai già un account?{" "}
          <Link
            to={`/accedi${redirectTo !== "/" ? `?redirectTo=${encodeURIComponent(redirectTo)}` : ""}`}
            className="font-semibold text-white underline decoration-white/30 underline-offset-4 transition hover:decoration-white"
          >
            Accedi
          </Link>
        </>
      }
    >
      <Form method="post" className="space-y-4" noValidate>
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <FormError message={data?.message} />
        <Field
          label="Username"
          name="username"
          autoComplete="username"
          defaultValue={data?.values?.username}
          error={data?.fields?.username}
          hint="Da 3 a 150 caratteri: lettere, numeri e @ . + - _"
          required
          autoFocus
        />
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={data?.values?.email}
          error={data?.fields?.email}
          required
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          error={data?.fields?.password}
          hint="Almeno 8 caratteri, non solo numeri."
          required
        />
        <Field label="Conferma password" name="confirm" type="password" autoComplete="new-password" error={data?.fields?.confirm} required />
        <button type="submit" disabled={submitting} className={clsx(primaryButtonClass, "h-12 w-full text-[15px] disabled:opacity-60")}>
          {submitting ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <UserPlus className="h-5 w-5" aria-hidden />}
          {submitting ? "Creazione dell'account…" : "Crea account"}
        </button>
      </Form>
    </AuthShell>
  );
}
