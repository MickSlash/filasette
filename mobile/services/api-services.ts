import APIClient, { axiosInstance } from "./api-client";
import { MediaProps, FetchResponse, ContinueWatchingResponse, ProfileMediaList, PublicProfile, ProgressResponse, User, PremiumCheckout, PremiumPlanId, PremiumPlans, PremiumSubscription } from "../types/types";

// L'API non ha un elenco pubblico dei generi: si ricavano dai titoli del catalogo (vedi useGenresType)
export const getGenresType = (type: "film" | "serietv" | "anime") => new APIClient<FetchResponse<MediaProps>>(`/${type}/`);
export const getPopularMedia = new APIClient<FetchResponse<MediaProps>>("/media_filter/?filter_by=visualizzazioni");
export const getLatestMedia = new APIClient<FetchResponse<MediaProps>>("/media_filter/?filter_by=creato_in_data");
export const getAllMedia = (media: string) => new APIClient<FetchResponse<MediaProps>>(`${media}/`);
export const getMediaByGenre = (media_type: string) => new APIClient<FetchResponse<MediaProps>>(`/${media_type}/`);
export const getDetailMedia = (absolute_url: string) => new APIClient<MediaProps>(absolute_url);
export const getContinueWatching = new APIClient<ContinueWatchingResponse>("/continua/");
export const getFavorite = new APIClient<ProfileMediaList>("/my_profile/favorites/");
// "Da guardare" e "Visti" sono nel profilo pubblico dell'utente
export const getPublicProfile = (username: string) => new APIClient<PublicProfile>(`/profilo/${encodeURIComponent(username)}/`);
export const getProgress = (media_type: string, media_id: number) => new APIClient<ProgressResponse>(`/progresso/${media_type}/${media_id}/`);
export const saveProgress = new APIClient("/progresso/");
export const addDeleteLike = (action:"ADD" | "REMOVE") => new APIClient(`/my_profile/${action === "ADD" ? "add_to_favorites/" : "remove_from_favorites/"}`);
export const addDeleteWatched = () => new APIClient("/visto/");
export const logoutAPI = new APIClient("/auth/logout/");
export const editProfileAPI = new APIClient<User>("/my_profile/modifica/");
export const changePasswordAPI = new APIClient("/my_profile/password/");
export const changeEmailAPI = new APIClient<User>("/my_profile/email/");
export const changeUsernameAPI = new APIClient<User>("/my_profile/username/");
export const liveSearch = new APIClient<{ data: unknown[] }>("/cerca/");
export const postComment = (absolute_url: string) => new APIClient(`${absolute_url}commenta/`);
export const deleteUpdateComment = (absolute_url: string, id: number) => new APIClient(`${absolute_url}commento/${id}/`);

// Premium (PayPal Sandbox, contratto in docs/billing-api.md)
export const premiumPlansAPI = new APIClient<PremiumPlans>("/premium/piani/");
export const premiumSubscriptionAPI = new APIClient<PremiumSubscription>("/premium/abbonamento/");
export const startPremiumCheckout = async (piano: PremiumPlanId) =>
  (await axiosInstance.post<PremiumCheckout>("/premium/abbonamento/", { piano, ritorno: "app" })).data;
export const confirmPremiumSubscription = async (subscription_id: string) =>
  (await axiosInstance.post<PremiumSubscription>("/premium/abbonamento/conferma/", { subscription_id })).data;
export const changePremiumSubscription = async (azione: "sospendi" | "riattiva" | "annulla") =>
  (await axiosInstance.post<PremiumSubscription>(`/premium/abbonamento/${azione}/`, {})).data;
