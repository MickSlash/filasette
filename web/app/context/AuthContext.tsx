import React, { createContext, useContext, useState, ReactNode } from "react";
import { User } from "~/types/types";

// Tipo del contesto
interface AuthContextType {
  userData: User | null;
  setUser: (userData: User | null) => void;
  clearSession: () => void;
  loading: boolean;
  token : string;
  setLoading: (loading: boolean) => void;
  setToken: (token: string) => void;
}

// Creazione del contesto
const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth deve essere usato all'interno di un AuthProvider");
  }
  return context;
};

// Componente Provider del contesto
export const AuthProvider: React.FC<{ children: ReactNode }> = ({
  children
}) => {
  const [userData, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState("");

  const clearSession = () => {
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{ userData, setUser, clearSession, loading, token, setToken, setLoading }}
    >
      {children}
    </AuthContext.Provider>
  );
};
