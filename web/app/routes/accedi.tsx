import { json, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Form, Link, useActionData, useLoaderData, useNavigation, useSearchParams } from "@remix-run/react";
import clsx from "clsx";
import { Loader2, LogIn } from "lucide-react";
import AuthShell from "~/components/auth/AuthShell";
import Field, { FormError } from "~/components/auth/Field";
import { primaryButtonClass } from "~/components/detail/DetailActions";
import { apiFetch, readErrors, type FieldErrors } from "~/utils/lcApi.server";
import { getBackdropPosters } from "~/utils/posters.server";
import { createUserSession, getUser, safeRedirect } from "~/utils/session.server";

export const meta: MetaFunction = () => [
  { title: "Accedi | Filasette" },
  { name: "description", content: "Accedi al tuo account Filasette." },
  { name: "robots", content: "noindex" },
];

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const redirectTo = safeRedirect(url.searchParams.get("redirectTo"));
  if (await getUser(request)) throw redirect(redirectTo);
  return json({ posters: await getBackdropPosters() });
}

type ActionData = { fields?: FieldErrors; message?: string; username?: string };

export async function action({ request }: ActionFunctionArgs) {
  const form = await request.formData();
  const username = String(form.get("username") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const redirectTo = safeRedirect(form.get("redirectTo"));

  if (!username || !password) {
    return json<ActionData>({ message: "Inserisci username e password.", username }, { status: 400 });
  }

  let response: Response;
  try {
    response = await apiFetch("api-token-auth/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
  } catch {
    return json<ActionData>({ message: "Il server non risponde: riprova tra poco.", username }, { status: 502 });
  }

  if (response.ok) {
    const { token } = (await response.json()) as { token: string };
    return createUserSession(request, token, redirectTo);
  }
  if (response.status === 429) {
    return json<ActionData>({ message: "Troppi tentativi: riprova tra qualche minuto.", username }, { status: 429 });
  }
  const { message } = await readErrors(response);
  return json<ActionData>(
    { message: message.startsWith("Impossibile") ? "Username o password non corretti." : message, username },
    { status: 400 },
  );
}

export default function LoginPage() {
  const { posters } = useLoaderData<typeof loader>();
  const data = useActionData<typeof action>();
  const [params] = useSearchParams();
  const navigation = useNavigation();
  const submitting = navigation.state !== "idle" && navigation.formAction?.startsWith("/accedi");
  const redirectTo = params.get("redirectTo") ?? "/";

  return (
    <AuthShell
      posters={posters}
      title="Bentornato"
      subtitle="Accedi per salvare i preferiti e riprendere da dove eri rimasto."
      footer={
        <>
          Non hai un account?{" "}
          <Link
            to={`/registrati${redirectTo !== "/" ? `?redirectTo=${encodeURIComponent(redirectTo)}` : ""}`}
            className="font-semibold text-white underline decoration-white/30 underline-offset-4 transition hover:decoration-white"
          >
            Registrati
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
          defaultValue={data?.username}
          required
          autoFocus
        />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <button type="submit" disabled={submitting} className={clsx(primaryButtonClass, "h-12 w-full text-[15px] disabled:opacity-60")}>
          {submitting ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <LogIn className="h-5 w-5" aria-hidden />}
          {submitting ? "Accesso in corso…" : "Accedi"}
        </button>
      </Form>
    </AuthShell>
  );
}
