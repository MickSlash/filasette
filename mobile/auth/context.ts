import { createContext } from "react";
import { User } from "../types/types";


const AuthContext = createContext<{
  user: User | null;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
}>({
  user: null,
  setUser: () => { },
});


export default AuthContext;