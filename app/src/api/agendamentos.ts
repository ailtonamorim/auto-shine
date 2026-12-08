import { api } from "./client";
import { Agendamento } from "../types";

export interface SlotDisponibilidade {
  hora: string;
  disponivel: boolean;
}

export interface Disponibilidade {
  aberto: boolean;
  horarios: SlotDisponibilidade[];
  mensagem?: string;
}

// A disponibilidade depende da duração do serviço, por isso o servicoId é obrigatório.
export async function getDisponibilidade(lojaId: number, servicoId: number, data: string): Promise<Disponibilidade> {
  return api.get<Disponibilidade>(`/api/lojas/${lojaId}/disponibilidade?servicoId=${servicoId}&data=${encodeURIComponent(data)}`);
}

export async function getMeusAgendamentos(token: string): Promise<Agendamento[]> {
  const data = await api.get<{ agendamentos: Agendamento[] }>("/api/agendamentos/me", token);
  return data.agendamentos;
}

export async function criarAgendamento(
  token: string,
  payload: { lojaId: number; servicoId: number; data: string; hora: string; veiculo: string; notas?: string; formaPagamento: string }
): Promise<Agendamento> {
  const data = await api.post<{ agendamento: Agendamento }>("/api/agendamentos", payload, token);
  return data.agendamento;
}

// O servidor exige a revisão atual (evita cancelar uma versão desatualizada) e um motivo.
export async function cancelarAgendamento(token: string, id: number, revisao: number, motivo: string): Promise<void> {
  await api.put(`/api/agendamentos/${id}/cancelar`, { revisao, motivo }, token);
}

export async function avaliarLoja(
  token: string,
  payload: { lojaId: number; agendamentoId?: number; nota: number; comentario: string; nomeCliente?: string }
): Promise<void> {
  await api.post("/api/avaliacoes", payload, token);
}
