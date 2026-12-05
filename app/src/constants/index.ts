// Servidor publicado: funciona em qualquer rede (Wi-Fi ou 4G), sem depender do IP do computador.
// Para usar um servidor local, crie app/.env com EXPO_PUBLIC_API_URL=http://SEU_IP:3000
export const API_URL = process.env.EXPO_PUBLIC_API_URL || "https://auto-shine-jepz.onrender.com";

export const COLORS = {
  bg: "#05070b",
  bgSoft: "#0b1320",
  card: "#0f1724",
  primary: "#2f7fff",
  text: "#e8edf5",
  muted: "#6b7a99",
  border: "#1d2b40",
  danger: "#e05252",
  success: "#3ecf8e",
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
};

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
};
