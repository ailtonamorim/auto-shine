import { api } from "./client";
import { Usuario } from "../types";

interface LoginResponse {
  token: string;
  usuario: Usuario;
}

interface SignupResponse {
  token: string;
  usuario: Usuario;
}

// O servidor responde { token, user }; o app guarda como "usuario".
export async function login(email: string, senha: string): Promise<LoginResponse> {
  const data = await api.post<{ token: string; user?: Usuario; usuario?: Usuario }>("/api/auth/login", { email, senha });
  return { token: data.token, usuario: (data.usuario || data.user) as Usuario };
}

export async function signup(
  nome: string,
  email: string,
  senha: string,
  telefone?: string
): Promise<SignupResponse> {
  return api.post<SignupResponse>("/api/auth/signup", { nome, email, senha, telefone });
}

export async function getMe(token: string): Promise<Usuario> {
  const data = await api.get<{ usuario?: Usuario; user?: Usuario }>("/api/auth/me", token);
  return (data.usuario || data.user) as Usuario;
}
