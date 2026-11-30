import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Text,
  View,
  TouchableOpacity,
  StatusBar,
} from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import tw from 'twrnc';
import LottieView from 'lottie-react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format, isValid, parseISO } from 'date-fns';
import { it } from 'date-fns/locale';
import { useAuth } from '../../../auth/useAuth';
import PremiumBadge from '../../../components/PremiumBadge';
import { PREMIUM_UNAVAILABLE, showPremiumCancelled, usePremium } from '../../../hooks/usePremium';
import { PremiumPlan, PremiumStatus } from '../../../types/types';

const STATO: Record<PremiumStatus, { label: string; color: string }> = {
  APPROVAL_PENDING: { label: 'In attesa di approvazione', color: '#60A5FA' },
  APPROVED: { label: 'Approvato, in attivazione', color: '#60A5FA' },
  ACTIVE: { label: 'Attivo', color: '#34D399' },
  SUSPENDED: { label: 'Sospeso', color: '#FBBF24' },
  CANCELLED: { label: 'Annullato', color: '#F87171' },
  EXPIRED: { label: 'Scaduto', color: '#A3A3A3' },
};

const formatDate = (value?: string | null) => {
  if (!value) return null;
  const date = parseISO(value);
  return isValid(date) ? format(date, 'd MMMM yyyy', { locale: it }) : null;
};

const isFuture = (value?: string | null) => {
  if (!value) return false;
  const date = parseISO(value);
  return isValid(date) && date.getTime() > Date.now();
};

// "1.70" EUR -> "1,70 €", "15.00" EUR -> "15 €"
const formatPrice = (prezzo: string, valuta: string) => {
  const value = Number(prezzo);
  const amount = Number.isFinite(value)
    ? Number.isInteger(value) ? String(value) : value.toFixed(2).replace('.', ',')
    : prezzo;
  return `${amount} ${valuta === 'EUR' ? '€' : valuta}`;
};

const intervalLabel = (plan: PremiumPlan) => (plan.intervallo === 'YEAR' ? 'anno' : 'mese');

// Risparmio dell'annuale rispetto a 12 mesi del mensile
const yearlySaving = (piani: PremiumPlan[]) => {
  const monthly = Number(piani.find((p) => p.intervallo === 'MONTH')?.prezzo);
  const yearly = Number(piani.find((p) => p.intervallo === 'YEAR')?.prezzo);
  if (!(monthly > 0) || !(yearly > 0)) return null;
  const saving = Math.round((1 - yearly / (monthly * 12)) * 100);
  return saving > 0 ? saving : null;
};

const Row = ({ label, value, color = '#FFFFFF', first = false }: { label: string; value: string; color?: string; first?: boolean }) => (
  <View style={tw.style(`flex-row items-center justify-between py-1`, !first && `border-t border-neutral-800/60`)}>
    <Text style={tw`text-neutral-400 text-xs`}>{label}</Text>
    <Text style={[tw`font-semibold text-xs`, { color }]}>{value}</Text>
  </View>
);

const Abbonamento = () => {
  const { user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ subscription_id?: string; annullato?: string }>();
  const {
    plans,
    subscription,
    refresh,
    subscribe,
    checkoutPlan,
    confirmSubscription,
    isConfirming,
    requestAction,
    pendingAction,
  } = usePremium();

  // Ritorno da PayPal quando il sistema ha aperto l'app con il link (vedi app/+native-intent.tsx)
  const returnedId = typeof params.subscription_id === 'string' ? params.subscription_id : undefined;
  const returnedCancelled = params.annullato === '1';
  useEffect(() => {
    if (returnedId) {
      confirmSubscription(returnedId);
      router.setParams({ subscription_id: undefined });
    } else if (returnedCancelled) {
      showPremiumCancelled();
      router.setParams({ annullato: undefined });
    }
  }, [returnedId, returnedCancelled, confirmSubscription, router]);

  // Trascina per aggiornare: rilegge piani e stato dall'API
  const [pulling, setPulling] = useState(false);
  const onPullRefresh = useCallback(async () => {
    setPulling(true);
    try {
      await refresh();
    } finally {
      setPulling(false);
    }
  }, [refresh]);

  const info = plans.data;
  const piani = info?.piani ?? [];
  const vantaggi = info?.vantaggi ?? [];
  const abbonamento = subscription.data?.abbonamento ?? null;
  const stato = abbonamento?.stato;
  const isPremium = subscription.data?.premium ?? user?.premium ?? false;

  const loading = plans.isPending || (Boolean(user) && subscription.isPending);
  const unavailable = !loading && (plans.isError || subscription.isError || info?.disponibile !== true);
  const busy = checkoutPlan !== null || isConfirming || pendingAction !== null;

  const showDetails = Boolean(abbonamento) && stato !== 'APPROVAL_PENDING';
  const canSubscribe = !unavailable && stato !== 'ACTIVE' && stato !== 'SUSPENDED' && stato !== 'APPROVED';
  const currentPlan = piani.find((p) => p.id === abbonamento?.piano);
  const saving = yearlySaving(piani);

  const prossimoRinnovo = formatDate(abbonamento?.prossimo_rinnovo);
  const attivoFinoAl = formatDate(abbonamento?.attivo_fino_al);
  const attivoFinoAlFuturo = isFuture(abbonamento?.attivo_fino_al);

  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor="#000000" />
      <Stack.Screen
        options={{
          headerTitle: 'Abbonamento',
          headerTintColor: '#E7EFFF',
          headerStyle: { backgroundColor: '#000000' },
          headerTitleStyle: {
            fontFamily: 'Oswald_700Bold',
            fontSize: 20,
          },
        }}
      />

      <ScrollView
        style={tw`flex-1 bg-black`}
        contentContainerStyle={tw`pb-12 px-4 pt-3`}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={onPullRefresh}
            tintColor="#60A5FA"
            colors={['#2563EB']}
            progressBackgroundColor="#171717"
          />
        }
      >
        <View style={tw`items-center`}>
          {/* Animazione Lottie Premium */}
          <View style={tw`items-center justify-center my-2`}>
            <LottieView
              source={require('../../../assets/animations/premium.json')}
              style={{ width: 170, height: 170 }}
              autoPlay
              loop
              resizeMode="contain"
            />
          </View>

          {isPremium && <PremiumBadge size="md" style={tw`self-center mb-2`} />}
          <Text
            style={tw.style(
              `text-[#E7EFFF] text-2xl font-bold tracking-wider uppercase text-center`,
              { fontFamily: 'Oswald_700Bold' }
            )}
          >
            {isPremium ? 'Membro Premium Filasette' : 'Sblocca Filasette Premium'}
          </Text>
          <Text style={tw`text-neutral-400 text-xs text-center mt-1 px-4 leading-5`}>
            {isPremium
              ? 'Grazie per sostenere la nostra community. Benvenuto tra i migliori!'
              : 'Sostieni Filasette e personalizza il tuo profilo.'}
          </Text>

          {/* Conferma del pagamento in corso */}
          {isConfirming && (
            <View style={tw`w-full bg-blue-600/15 border border-blue-500/40 rounded-2xl p-4 mt-6 flex-row items-center`}>
              <ActivityIndicator size="small" color="#60A5FA" style={tw`mr-3`} />
              <Text style={tw`flex-1 text-blue-200 text-xs leading-5`}>
                Verifica del pagamento con PayPal in corso…
              </Text>
            </View>
          )}

          {loading ? (
            <View style={tw`w-full items-center py-12`}>
              <ActivityIndicator size="large" color="#60A5FA" />
            </View>
          ) : (
            <View style={tw`w-full`}>
              {/* Dettagli dell'abbonamento */}
              {showDetails && abbonamento && (
                <View style={tw`w-full bg-neutral-900 border border-neutral-800 rounded-3xl p-5 mt-6 shadow-lg`}>
                  <View style={tw`flex-row items-center justify-between pb-3 border-b border-neutral-800`}>
                    <Text
                      style={tw.style(
                        `text-white text-base font-bold tracking-wide uppercase`,
                        { fontFamily: 'Oswald_700Bold' }
                      )}
                    >
                      Dettagli Piano
                    </Text>
                    <View style={tw`bg-blue-600/20 border border-blue-500/40 rounded-full px-3 py-1 flex-row items-center`}>
                      <View style={tw`w-2 h-2 rounded-full bg-blue-400 mr-1.5`} />
                      <Text style={tw`text-blue-400 text-[11px] font-bold uppercase`}>
                        {currentPlan?.nome ?? (abbonamento.piano === 'annuale' ? 'Premium annuale' : 'Premium mensile')}
                      </Text>
                    </View>
                  </View>

                  <View style={tw`mt-4 gap-3`}>
                    <Row
                      first
                      label="Stato"
                      value={STATO[abbonamento.stato]?.label ?? abbonamento.stato}
                      color={STATO[abbonamento.stato]?.color}
                    />
                    {currentPlan && (
                      <Row
                        label="Importo"
                        value={`${formatPrice(currentPlan.prezzo, currentPlan.valuta)} / ${intervalLabel(currentPlan)}`}
                      />
                    )}
                    {stato === 'ACTIVE' && prossimoRinnovo && (
                      <Row label="Prossimo rinnovo" value={prossimoRinnovo} color="#60A5FA" />
                    )}
                    {attivoFinoAl && (
                      <Row
                        label={attivoFinoAlFuturo ? 'Pagato fino al' : 'Terminato il'}
                        value={attivoFinoAl}
                        color={attivoFinoAlFuturo ? '#34D399' : '#A3A3A3'}
                      />
                    )}
                  </View>

                  {stato === 'SUSPENDED' && (
                    <Text style={tw`text-amber-300/90 text-xs leading-5 mt-4`}>
                      I rinnovi sono in pausa{attivoFinoAlFuturo && attivoFinoAl ? `: Premium resta attivo fino al ${attivoFinoAl}.` : '.'}
                    </Text>
                  )}
                  {(stato === 'CANCELLED' || stato === 'EXPIRED') && attivoFinoAlFuturo && attivoFinoAl && (
                    <Text style={tw`text-neutral-400 text-xs leading-5 mt-4`}>
                      Nessun rinnovo previsto: i vantaggi Premium restano attivi fino al {attivoFinoAl}.
                    </Text>
                  )}

                  {/* Azioni sull'abbonamento */}
                  {!unavailable && (stato === 'ACTIVE' || stato === 'SUSPENDED' || stato === 'APPROVED') && (
                    <View style={tw`mt-5 pt-4 border-t border-neutral-800 gap-2.5`}>
                      {stato === 'ACTIVE' && (
                        <ActionButton
                          label="Sospendi rinnovi"
                          icon="pause-circle-outline"
                          loading={pendingAction === 'sospendi'}
                          disabled={busy}
                          onPress={() => requestAction('sospendi')}
                        />
                      )}
                      {stato === 'SUSPENDED' && (
                        <ActionButton
                          label="Riattiva abbonamento"
                          icon="play-circle-outline"
                          primary
                          loading={pendingAction === 'riattiva'}
                          disabled={busy}
                          onPress={() => requestAction('riattiva')}
                        />
                      )}
                      {(stato === 'ACTIVE' || stato === 'SUSPENDED') && (
                        <ActionButton
                          label="Annulla abbonamento"
                          icon="close-circle-outline"
                          danger
                          loading={pendingAction === 'annulla'}
                          disabled={busy}
                          onPress={() => requestAction('annulla')}
                        />
                      )}
                      {stato === 'APPROVED' && (
                        <ActionButton
                          label="Aggiorna stato"
                          icon="refresh"
                          loading={subscription.isRefetching}
                          disabled={busy}
                          onPress={refresh}
                        />
                      )}
                    </View>
                  )}
                </View>
              )}

              {/* Premium non disponibile (billing non configurato o API non raggiungibile) */}
              {unavailable && (
                <View style={tw`w-full bg-neutral-900 border border-neutral-800 rounded-3xl p-5 mt-6 items-center`}>
                  <MaterialCommunityIcons name="cloud-off-outline" size={30} color="#9CA3AF" />
                  <Text
                    style={tw.style(
                      `text-white text-base font-bold tracking-wide uppercase text-center mt-2`,
                      { fontFamily: 'Oswald_700Bold' }
                    )}
                  >
                    {PREMIUM_UNAVAILABLE}
                  </Text>
                  <Text style={tw`text-neutral-400 text-xs text-center leading-5 mt-1`}>
                    Gli abbonamenti torneranno disponibili a breve. Riprova più tardi.
                  </Text>
                  <TouchableOpacity
                    onPress={refresh}
                    style={tw`mt-4 bg-neutral-800 border border-neutral-700 py-2.5 px-6 rounded-xl items-center`}
                    activeOpacity={0.8}
                  >
                    <Text style={tw`text-white font-bold text-xs tracking-wider uppercase`}>Riprova</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Pagamento lasciato a metà */}
              {canSubscribe && stato === 'APPROVAL_PENDING' && (
                <View style={tw`w-full bg-neutral-900 border border-neutral-800 rounded-2xl p-4 mt-6 flex-row items-center`}>
                  <MaterialCommunityIcons name="progress-clock" size={18} color="#60A5FA" style={tw`mr-2`} />
                  <Text style={tw`flex-1 text-neutral-400 text-xs leading-5`}>
                    L'ultimo pagamento non è stato completato: scegli un piano per riprovare.
                  </Text>
                </View>
              )}

              {/* Piani disponibili */}
              {canSubscribe && piani.length > 0 && (
                <View style={tw`w-full mt-6 gap-4`}>
                  {piani.map((plan) => {
                    const yearly = plan.intervallo === 'YEAR';
                    const loadingPlan = checkoutPlan === plan.id;
                    return (
                      <View
                        key={plan.id}
                        style={tw.style(
                          `w-full bg-neutral-900 rounded-3xl p-5 relative overflow-hidden`,
                          yearly ? `border-2 border-blue-500/60 shadow-lg` : `border border-neutral-800`
                        )}
                      >
                        {yearly && saving && (
                          <View style={tw`absolute top-0 right-0 bg-blue-600 rounded-bl-xl px-3 py-1`}>
                            <Text style={tw`text-white text-[10px] font-bold uppercase tracking-wider`}>
                              Risparmia {saving}%
                            </Text>
                          </View>
                        )}

                        <View style={tw.style(`flex-row justify-between items-start`, yearly && `mt-1`)}>
                          <View>
                            <Text
                              style={tw.style(
                                `text-white text-lg font-bold tracking-wider uppercase`,
                                { fontFamily: 'Oswald_700Bold' }
                              )}
                            >
                              {plan.nome}
                            </Text>
                            <Text style={tw`text-blue-400 font-black text-xl mt-1`}>
                              {formatPrice(plan.prezzo, plan.valuta)}{' '}
                              <Text style={tw`text-neutral-400 text-xs font-normal`}>/ {intervalLabel(plan)}</Text>
                            </Text>
                          </View>
                        </View>

                        <TouchableOpacity
                          disabled={busy}
                          onPress={() => subscribe(plan.id)}
                          style={tw.style(
                            `mt-4 py-2.5 rounded-xl items-center flex-row justify-center`,
                            yearly ? `bg-blue-600 shadow-md` : `bg-neutral-800 border border-neutral-700`,
                            busy && !loadingPlan && `opacity-50`
                          )}
                          activeOpacity={0.8}
                          accessibilityRole="button"
                          accessibilityLabel={`Attiva ${plan.nome} con PayPal Sandbox`}
                        >
                          {loadingPlan && <ActivityIndicator size="small" color="#FFFFFF" style={tw`mr-2`} />}
                          <Text style={tw`text-white font-bold text-xs tracking-wider uppercase`}>
                            {loadingPlan ? 'Apertura di PayPal…' : `Attiva ${yearly ? 'annuale' : 'mensile'}`}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              )}

              {/* Vantaggi inclusi */}
              {!unavailable && vantaggi.length > 0 && (
                <View style={tw`w-full bg-neutral-900 border border-neutral-800 rounded-3xl p-5 mt-6`}>
                  <Text style={tw`text-neutral-300 text-xs font-bold uppercase tracking-wider mb-2.5`}>
                    {isPremium ? 'I tuoi vantaggi Premium' : 'Cosa include Premium'}
                  </Text>
                  <View style={tw`gap-2`}>
                    {vantaggi.map((vantaggio) => (
                      <View key={vantaggio} style={tw`flex-row items-center`}>
                        <MaterialCommunityIcons
                          name={isPremium ? 'check-decagram' : 'star-four-points-outline'}
                          size={16}
                          color={isPremium ? '#10B981' : '#60A5FA'}
                          style={tw`mr-2`}
                        />
                        <Text style={tw`flex-1 text-neutral-300 text-xs`}>{vantaggio}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Modalità Sandbox */}
              {!unavailable && (
                <View style={tw`w-full bg-neutral-900 border border-neutral-800 rounded-2xl p-4 mt-4 flex-row items-center`}>
                  <MaterialCommunityIcons name="information-outline" size={18} color="#60A5FA" style={tw`mr-2`} />
                  <Text style={tw`flex-1 text-neutral-400 text-xs leading-5`}>
                    Pagamenti in modalità PayPal Sandbox: nessun addebito reale.
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </>
  );
};

interface ActionButtonProps {
  label: string;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  primary?: boolean;
  danger?: boolean;
}

const ActionButton = ({ label, icon, onPress, loading, disabled, primary, danger }: ActionButtonProps) => {
  const color = primary ? '#FFFFFF' : danger ? '#F87171' : '#E5E5E5';
  return (
    <TouchableOpacity
      disabled={disabled}
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      style={tw.style(
        `py-2.5 rounded-xl items-center flex-row justify-center border`,
        primary
          ? `bg-blue-600 border-blue-500`
          : danger
            ? `bg-red-500/10 border-red-500/40`
            : `bg-neutral-800 border-neutral-700`,
        disabled && !loading && `opacity-50`
      )}
    >
      {loading ? (
        <ActivityIndicator size="small" color={color} style={tw`mr-2`} />
      ) : (
        <MaterialCommunityIcons name={icon} size={16} color={color} style={tw`mr-2`} />
      )}
      <Text style={[tw`font-bold text-xs tracking-wider uppercase`, { color }]}>{label}</Text>
    </TouchableOpacity>
  );
};

export default Abbonamento;
