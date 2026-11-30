import axios from "axios"
import { API_URL, fixMediaUrls } from "../services/config";

const getAuthToken = async (username: string, password: string) => {
    try {
        const response = await axios.post(`${API_URL}/api-token-auth/`, {
            username,
            password
        })
        const token = response.data.token;
        return token
    } catch (error) {
        console.log("Errore", error);
        return null;
    }
}

const getUserbyToken = async (token: string) => {
    const response = await axios.get(`${API_URL}/my_profile/`, {
        headers: {
            Authorization: `Token ${token}`
        }
    })
    response.data = fixMediaUrls(response.data);
    return response;
}

export { getAuthToken, getUserbyToken };
