import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Alert, Platform } from "react-native";
import axios from "axios";
import * as WebBrowser from "expo-web-browser";
import Toast from "react-native-toast-message";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import AuthContext from "../auth/context";
import {
  changePremiumSubscription,
  confirmPremiumSubscription,
  premiumPlansAPI,
  premiumSubscriptionAPI,
  startPremiumCheckout,
} from "../services/api-services";
import {
  PREMIUM_RETURN_URL,
  beginPremiumCheckout,
  endPremiumCheckout,
  parsePremiumReturn,
  takeCapturedPremiumLink,
} from "../services/premium-checkout";
import { PremiumPlanId, PremiumSubscription } from "../types/types";

export type PremiumAction = "sospendi" | "riattiva" | "annulla";

export const PREMIUM_UNAVAILABLE = "Premium non disponibile al momento";

// Le query "premium" non vengono salvate su disco (vedi app/_layout.tsx): lo stato è sempre quello dell'API
export const premiumKeys = {
  all: ["premium"] as const,
  piani: ["premium", "piani"] as const,
  abbonamento: (username: string | null) => ["premium", "abbonamento", username] as const,
};

// Messaggio dell'API ({"detail": "..."} o {"campo": ["..."]}), altrimenti `fallback`
export const premiumErrorMessage = (error: unknown, fallback: string) => {
  if (axios.isAxiosError(error)) {
    const data: unknown = error.response?.data;
    if (data && typeof data === "object") {
      const detail = (data as { detail?: unknown }).detail;
      if (typeof detail === "string" && detail.trim()) return detail;
      for (const value of Object.values(data)) {
        const first = Array.isArray(value) ? value[0] : value;
        if (typeof first === "string" && first.trim()) return first;
      }
    }
    if (error.response?.status === 503) return PREMIUM_UNAVAILABLE;
    if (!error.response) return "Connessione non riuscita. Controlla la rete e riprova.";
  }
  return fallback;
};

const showError = (title: string, message: string) =>
  Toast.show({ type: "error", text1: title, text2: message, position: "top", visibilityTime: 4500 });

export const showPremiumCancelled = () =>
  Toast.show({
    type: "info",
    text1: "Pagamento annullato",
    text2: "Nessun addebito: puoi attivare Premium quando vuoi.",
    position: "top",
    visibilityTime: 3500,
  });

// Ogni subscription_id si conferma una volta sola (sessione PayPal e deep link possono arrivare entrambi)
const confirmedIds = new Set<string>();

const ACTION_COPY: Record<PremiumAction, { title: string; message: string; button: string; done: string }> = {
  sospendi: {
    title: "Sospendere l'abbonamento?",
    message:
      "I prossimi rinnovi non verranno addebitati finché non lo riattivi. Premium resta attivo fino alla fine del periodo già pagato.",
    button: "Sospendi",
    done: "Abbonamento sospeso",
  },
  riattiva: {
    title: "Riattivare l'abbonamento?",
    message: "I rinnovi riprenderanno alla prossima scadenza (PayPal Sandbox, nessun addebito reale).",
    button: "Riattiva",
    done: "Abbonamento riattivato",
  },
  annulla: {
    title: "Annullare l'abbonamento?",
    message:
      "L'annullamento è definitivo: per tornare Premium servirà un nuovo abbonamento. I vantaggi restano attivi fino alla fine del periodo già pagato.",
    button: "Annulla abbonamento",
    done: "Abbonamento annullato",
  },
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const usePremium = () => {
  const { user, setUser } = useContext(AuthContext);
  const queryClient = useQueryClient();
  const username = user?.user ?? null;

  const plans = useQuery({
    queryKey: premiumKeys.piani,
    queryFn: () => premiumPlansAPI.get_all(),
    staleTime: 60 * 1000,
    retry: 1,
  });

  const subscription = useQuery({
    queryKey: premiumKeys.abbonamento(username),
    queryFn: () => premiumSubscriptionAPI.get_all(),
    enabled: Boolean(username),
    staleTime: 0,
    retry: 1,
  });

  // Il flag del profilo (GET /my_profile/) segue lo stato letto dall'API
  const serverPremium = subscription.data?.premium;
  useEffect(() => {
    if (serverPremium === undefined) return;
    setUser((current) => (current && current.premium !== serverPremium ? { ...current, premium: serverPremium } : current));
  }, [serverPremium, setUser]);

  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: premiumKeys.all }),
    [queryClient]
  );

  // Le risposte di conferma e delle azioni hanno lo stesso formato di GET /premium/abbonamento/
  const applyState = useCallback(
    (data: PremiumSubscription) => {
      queryClient.setQueryData(premiumKeys.abbonamento(username), data);
      setUser((current) => (current ? { ...current, premium: data.premium } : current));
      queryClient.invalidateQueries({ queryKey: premiumKeys.all });
    },
    [queryClient, setUser, username]
  );

  const confirmMutation = useMutation({
    mutationKey: ["premium", "conferma"],
    mutationFn: confirmPremiumSubscription,
    retry: false,
    onSuccess: (data) => {
      applyState(data);
      if (data.premium) {
        Toast.show({
          type: "success",
          text1: "Benvenuto in Premium!",
          text2: "L'abbonamento è attivo: i vantaggi sono già disponibili.",
          position: "top",
          visibilityTime: 4000,
        });
      } else {
        Toast.show({
          type: "info",
          text1: "Pagamento in verifica",
          text2: "PayPal sta completando l'attivazione: aggiorna tra qualche istante.",
          position: "top",
          visibilityTime: 4500,
        });
      }
    },
    onError: (error, subscriptionId) => {
      confirmedIds.delete(subscriptionId);
      showError("Attivazione non completata", premiumErrorMessage(error, "Impossibile verificare il pagamento. Riprova più tardi."));
      refresh();
    },
  });
  const confirmAsync = confirmMutation.mutateAsync;

  const confirmSubscription = useCallback(
    async (subscriptionId: string) => {
      if (confirmedIds.has(subscriptionId)) return;
      confirmedIds.add(subscriptionId);
      try {
        await confirmAsync(subscriptionId);
      } catch {
        // già mostrato da onError
      }
    },
    [confirmAsync]
  );

  const actionMutation = useMutation({
    mutationKey: ["premium", "azione"],
    mutationFn: changePremiumSubscription,
    retry: false,
    onSuccess: (data, azione) => {
      applyState(data);
      Toast.show({ type: "success", text1: ACTION_COPY[azione].done, position: "top", visibilityTime: 3000 });
    },
    onError: (error) => {
      showError("Operazione non riuscita", premiumErrorMessage(error, "Impossibile aggiornare l'abbonamento. Riprova più tardi."));
      refresh();
    },
  });
  const runAction = actionMutation.mutate;

  // Sospendi / riattiva / annulla, dopo la conferma dell'utente
  const requestAction = useCallback(
    (azione: PremiumAction) => {
      const copy = ACTION_COPY[azione];
      Alert.alert(copy.title, copy.message, [
        { text: "Indietro", style: "cancel" },
        {
          text: copy.button,
          style: azione === "annulla" ? "destructive" : "default",
          onPress: () => runAction(azione),
        },
      ]);
    },
    [runAction]
  );

  // Checkout: l'API crea l'abbonamento, PayPal (Sandbox) lo fa approvare e torna all'app
  const [checkoutPlan, setCheckoutPlan] = useState<PremiumPlanId | null>(null);
  const checkoutBusy = useRef(false);

  const subscribe = useCallback(
    async (piano: PremiumPlanId) => {
      if (checkoutBusy.current) return;
      checkoutBusy.current = true;
      setCheckoutPlan(piano);
      try {
        const { approva_url } = await startPremiumCheckout(piano);

        let returnUrl: string | null = null;
        beginPremiumCheckout();
        try {
          const result = await WebBrowser.openAuthSessionAsync(approva_url, PREMIUM_RETURN_URL);
          if (result.type === "success") {
            returnUrl = result.url;
          } else if (Platform.OS === "android") {
            // Su Android il deep link di ritorno può arrivare subito dopo la chiusura della scheda
            await wait(700);
          }
        } finally {
          endPremiumCheckout();
        }
        const captured = takeCapturedPremiumLink();
        const esito = parsePremiumReturn(returnUrl ?? captured ?? "");

        if (esito.subscriptionId) {
          await confirmSubscription(esito.subscriptionId);
        } else {
          // Annullato su PayPal o scheda chiusa: nessun errore, si rilegge solo lo stato
          showPremiumCancelled();
          refresh();
        }
      } catch (error) {
        showError("Pagamento non avviato", premiumErrorMessage(error, "Impossibile aprire PayPal. Riprova più tardi."));
        refresh();
      } finally {
        checkoutBusy.current = false;
        setCheckoutPlan(null);
      }
    },
    [confirmSubscription, refresh]
  );

  return {
    plans,
    subscription,
    refresh,
    subscribe,
    checkoutPlan,
    confirmSubscription,
    isConfirming: confirmMutation.isPending,
    requestAction,
    pendingAction: actionMutation.isPending ? actionMutation.variables ?? null : null,
  };
};
