import React, { useEffect, useState, useCallback } from "react";
import {
  View, Text, FlatList, StyleSheet, ActivityIndicator, RefreshControl,
  TouchableOpacity, Alert, Modal, TextInput, KeyboardAvoidingView, Platform,
} from "react-native";
import { getMeusAgendamentos, cancelarAgendamento, avaliarLoja } from "../../api/agendamentos";
import { useAuth } from "../../context/AuthContext";
import { Agendamento } from "../../types";
import { formatarData, formatarPreco } from "../../utils";
import { COLORS, SPACING, RADIUS } from "../../constants";

// Mesmos status do servidor e do site.
const STATUS_LABEL: Record<string, string> = {
  pendente: "Pendente",
  confirmado: "Confirmado",
  finalizado: "Finalizado",
  cancelado: "Cancelado",
  expirado: "Expirado",
};

const STATUS_COR: Record<string, string> = {
  pendente: "#f59e0b",
  confirmado: COLORS.primary,
  finalizado: COLORS.success,
  cancelado: COLORS.danger,
  expirado: COLORS.muted,
};

export default function AgendamentosScreen({ navigation }: any) {
  const { token, usuario } = useAuth();
  // Os hooks ficam antes de qualquer retorno: o React exige a mesma ordem em toda renderização.
  const [agendamentos, setAgendamentos] = useState<Agendamento[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [recarregando, setRecarregando] = useState(false);
  const [avaliando, setAvaliando] = useState<Agendamento | null>(null);
  const [nota, setNota] = useState(5);
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function carregar() {
    if (!token) return;
    try {
      const data = await getMeusAgendamentos(token);
      setAgendamentos(data);
    } catch (err: any) {
      Alert.alert("Erro", err.message || "Não foi possível carregar os agendamentos.");
    } finally {
      setCarregando(false);
      setRecarregando(false);
    }
  }

  useEffect(() => { carregar(); }, [token]);

  // Atualiza ao voltar para a aba (ex.: depois de o parceiro confirmar ou finalizar).
  useEffect(() => navigation.addListener?.("focus", () => { carregar(); }), [navigation, token]);

  const onRecarregar = useCallback(() => {
    setRecarregando(true);
    carregar();
  }, [token]);

  if (!token) {
    return (
      <View style={[styles.centro, { padding: 32 }]}>
        <Text style={{ color: COLORS.text, fontSize: 18, fontWeight: "700", marginBottom: 8 }}>
          Seus agendamentos
        </Text>
        <Text style={{ color: COLORS.muted, textAlign: "center", marginBottom: 24 }}>
          Entre na sua conta para ver e gerenciar seus agendamentos.
        </Text>
        <TouchableOpacity
          style={{ backgroundColor: COLORS.primary, borderRadius: 12, padding: 14, width: "100%", alignItems: "center" }}
          onPress={() => navigation.navigate("Login")}
        >
          <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>Entrar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  function handleCancelar(item: Agendamento) {
    Alert.alert("Cancelar agendamento", "Tem certeza que deseja cancelar?", [
      { text: "Não", style: "cancel" },
      {
        text: "Sim, cancelar",
        style: "destructive",
        onPress: async () => {
          try {
            await cancelarAgendamento(token!, item.id, item.revisao, "Cancelado pelo cliente no aplicativo.");
            carregar();
          } catch (err: any) {
            Alert.alert("Erro", err.message || "Não foi possível cancelar.");
            carregar();
          }
        },
      },
    ]);
  }

  function abrirAvaliacao(item: Agendamento) {
    setNota(5);
    setComentario("");
    setAvaliando(item);
  }

  async function enviarAvaliacao() {
    if (!avaliando) return;
    if (comentario.trim().length < 8) {
      Alert.alert("Atenção", "Escreva um comentário com pelo menos 8 caracteres.");
      return;
    }
    setEnviando(true);
    try {
      await avaliarLoja(token!, {
        lojaId: avaliando.lojaId || avaliando.loja.id,
        agendamentoId: avaliando.id,
        nota,
        comentario: comentario.trim(),
        nomeCliente: usuario?.nome,
      });
      setAvaliando(null);
      Alert.alert("Obrigado! ⭐", "Sua avaliação foi publicada.");
      carregar();
    } catch (err: any) {
      Alert.alert("Erro", err.message || "Não foi possível enviar a avaliação.");
    } finally {
      setEnviando(false);
    }
  }

  if (carregando) {
    return (
      <View style={styles.centro}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.titulo}>Meus agendamentos</Text>
      </View>
      <FlatList
        data={agendamentos}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.lista}
        refreshControl={<RefreshControl refreshing={recarregando} onRefresh={onRecarregar} tintColor={COLORS.primary} />}
        ListEmptyComponent={<Text style={styles.vazio}>Você ainda não tem agendamentos.</Text>}
        renderItem={({ item }) => {
          const jaAvaliado = Boolean(item.avaliacao);
          const podeCancelar = ["pendente", "confirmado"].includes(item.status) && item.regras?.podeCancelar !== false;
          return (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.lojaNome} numberOfLines={1}>{item.loja.nome}</Text>
                <Text style={[styles.status, { color: STATUS_COR[item.status] || COLORS.muted }]}>
                  {STATUS_LABEL[item.status] || item.status}
                </Text>
              </View>
              <Text style={styles.servico}>{item.servico.nome}</Text>
              <Text style={styles.info}>📅 {formatarData(item.data)} às {item.hora}</Text>
              <Text style={styles.info}>💰 {formatarPreco(item.servico.preco)}</Text>
              {item.veiculo ? <Text style={styles.info}>🚗 {item.veiculo}</Text> : null}

              {item.status === "pendente" && (
                <Text style={styles.aviso}>Aguardando a confirmação do estabelecimento.</Text>
              )}

              {/* Código de retirada: o servidor só envia depois que a loja confirma. */}
              {item.status === "confirmado" && item.codigoRetirada ? (
                <View style={styles.codigoBox}>
                  <Text style={styles.codigoLabel}>🔑 Código de retirada</Text>
                  <Text style={styles.codigoCodigo}>{item.codigoRetirada}</Text>
                  <Text style={styles.codigoHint}>Mostre este código ao buscar o veículo</Text>
                </View>
              ) : null}

              {item.status === "finalizado" && (
                jaAvaliado ? (
                  <Text style={styles.aviso}>Você já avaliou este atendimento. Obrigado!</Text>
                ) : (
                  <TouchableOpacity style={styles.botaoAvaliar} onPress={() => abrirAvaliacao(item)}>
                    <Text style={styles.botaoAvaliarTexto}>⭐ Avaliar serviço</Text>
                  </TouchableOpacity>
                )
              )}

              {podeCancelar && (
                <TouchableOpacity style={styles.botaoCancelar} onPress={() => handleCancelar(item)}>
                  <Text style={styles.botaoCancelarTexto}>Cancelar</Text>
                </TouchableOpacity>
              )}
            </View>
          );
        }}
      />

      <Modal visible={!!avaliando} transparent animationType="slide" onRequestClose={() => setAvaliando(null)}>
        <KeyboardAvoidingView style={styles.modalFundo} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={styles.modalCaixa}>
            <Text style={styles.modalTitulo}>Avaliar {avaliando?.loja.nome}</Text>
            <View style={styles.estrelas}>
              {[1, 2, 3, 4, 5].map((n) => (
                <TouchableOpacity key={n} onPress={() => setNota(n)} hitSlop={6}>
                  <Text style={[styles.estrela, n <= nota && styles.estrelaAtiva]}>★</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.comentarioInput}
              placeholder="Conte como foi o atendimento (mínimo 8 caracteres)"
              placeholderTextColor={COLORS.muted}
              value={comentario}
              onChangeText={setComentario}
              multiline
              maxLength={1000}
            />
            <TouchableOpacity
              style={[styles.botaoEnviar, enviando && { opacity: 0.6 }]}
              onPress={enviarAvaliacao}
              disabled={enviando}
            >
              {enviando ? <ActivityIndicator color="#fff" /> : <Text style={styles.botaoEnviarTexto}>Publicar avaliação</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.botaoFechar} onPress={() => setAvaliando(null)} disabled={enviando}>
              <Text style={styles.botaoFecharTexto}>Agora não</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  centro: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: COLORS.bg },
  header: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.xl, paddingBottom: SPACING.md },
  titulo: { fontSize: 24, fontWeight: "800", color: COLORS.text },
  lista: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xl },
  vazio: { textAlign: "center", color: COLORS.muted, marginTop: SPACING.xl },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  lojaNome: { fontSize: 15, fontWeight: "700", color: COLORS.text, flex: 1, marginRight: SPACING.sm },
  status: { fontSize: 12, fontWeight: "600" },
  servico: { fontSize: 14, color: COLORS.text, marginBottom: 6 },
  info: { fontSize: 12, color: COLORS.muted, marginBottom: 2 },
  botaoCancelar: {
    marginTop: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.danger,
    borderRadius: RADIUS.sm,
    padding: SPACING.sm,
    alignItems: "center",
  },
  botaoCancelarTexto: { color: COLORS.danger, fontSize: 13, fontWeight: "600" },
  codigoBox: {
    marginTop: SPACING.sm,
    backgroundColor: COLORS.bgSoft,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  codigoLabel: { fontSize: 12, color: COLORS.muted, fontWeight: "600", marginBottom: 4 },
  codigoCodigo: { fontSize: 32, fontWeight: "900", color: COLORS.primary, letterSpacing: 8 },
  codigoHint: { fontSize: 11, color: COLORS.muted, marginTop: 4, textAlign: "center" },
  aviso: { fontSize: 12, color: COLORS.muted, marginTop: SPACING.sm },
  botaoAvaliar: {
    marginTop: SPACING.sm,
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.sm,
    padding: SPACING.sm,
    alignItems: "center",
  },
  botaoAvaliarTexto: { color: "#fff", fontSize: 14, fontWeight: "700" },
  modalFundo: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" },
  modalCaixa: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modalTitulo: { fontSize: 18, fontWeight: "800", color: COLORS.text, marginBottom: SPACING.md },
  estrelas: { flexDirection: "row", justifyContent: "center", gap: SPACING.sm, marginBottom: SPACING.md },
  estrela: { fontSize: 36, color: COLORS.border },
  estrelaAtiva: { color: "#fbbf24" },
  comentarioInput: {
    minHeight: 90,
    backgroundColor: COLORS.bgSoft,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.text,
    padding: SPACING.md,
    textAlignVertical: "top",
    marginBottom: SPACING.md,
  },
  botaoEnviar: { backgroundColor: COLORS.primary, borderRadius: RADIUS.md, padding: 14, alignItems: "center" },
  botaoEnviarTexto: { color: "#fff", fontSize: 15, fontWeight: "700" },
  botaoFechar: { padding: SPACING.md, alignItems: "center" },
  botaoFecharTexto: { color: COLORS.muted, fontSize: 14 },
});
