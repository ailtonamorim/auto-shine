import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Usuario } from "../types";

interface AuthState {
  token: string | null;
  usuario: Usuario | null;
  carregando: boolean;
}

interface AuthContextData extends AuthState {
  login: (token: string, usuario: Usuario) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextData>({} as AuthContextData);

const TOKEN_KEY = "@autoshine:token";
const USUARIO_KEY = "@autoshine:usuario";
const EXPIRA_EM_KEY = "@autoshine:expiraEm";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<AuthState>({
    token: null,
    usuario: null,
    carregando: true,
  });

  useEffect(() => {
    async function carregar() {
      try {
        const token = await AsyncStorage.getItem(TOKEN_KEY);
        const usuarioJson = await AsyncStorage.getItem(USUARIO_KEY);
        const expiraEm = Number(await AsyncStorage.getItem(EXPIRA_EM_KEY));
        if (token && usuarioJson && expiraEm > Date.now()) {
          setEstado({ token, usuario: JSON.parse(usuarioJson), carregando: false });
        } else {
          await Promise.all([
            AsyncStorage.removeItem(TOKEN_KEY),
            AsyncStorage.removeItem(USUARIO_KEY),
            AsyncStorage.removeItem(EXPIRA_EM_KEY),
          ]);
          setEstado((prev) => ({ ...prev, carregando: false }));
        }
      } catch {
        setEstado((prev) => ({ ...prev, carregando: false }));
      }
    }
    carregar();
  }, []);

  async function login(token: string, usuario: Usuario) {
    const payloadPart = token.split(".")[1];
    let expiraEm = Date.now() + 15 * 60 * 1000;
    if (payloadPart) {
      try {
        const payload = JSON.parse(atob(payloadPart.replace(/-/g, "+").replace(/_/g, "/")));
        if (typeof payload.exp === "number") expiraEm = payload.exp * 1000;
      } catch {}
    }
    await AsyncStorage.setItem(TOKEN_KEY, token);
    await AsyncStorage.setItem(USUARIO_KEY, JSON.stringify(usuario));
    await AsyncStorage.setItem(EXPIRA_EM_KEY, String(expiraEm));
    setEstado({ token, usuario, carregando: false });
  }

  async function logout() {
    await Promise.all([
      AsyncStorage.removeItem(TOKEN_KEY),
      AsyncStorage.removeItem(USUARIO_KEY),
      AsyncStorage.removeItem(EXPIRA_EM_KEY),
    ]);
    setEstado({ token: null, usuario: null, carregando: false });
  }

  return (
    <AuthContext.Provider value={{ ...estado, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
