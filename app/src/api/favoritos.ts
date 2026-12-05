import { api } from "./client";
import { Loja } from "../types";

// Mesmas rotas do site: GET /api/favoritos devolve { lojas }, POST/DELETE /api/favoritos/:lojaId.
export async function getFavoritos(token: string): Promise<Loja[]> {
  const data = await api.get<{ lojas: Loja[] }>("/api/favoritos", token);
  return data.lojas || [];
}

export async function favoritar(lojaId: number, token: string): Promise<void> {
  await api.post(`/api/favoritos/${lojaId}`, {}, token);
}

export async function desfavoritar(lojaId: number, token: string): Promise<void> {
  await api.delete(`/api/favoritos/${lojaId}`, token);
}
