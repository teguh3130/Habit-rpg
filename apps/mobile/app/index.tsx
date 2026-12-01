import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import type { ApiResponse, Health } from "@habit-rpg/shared";

const API = process.env.EXPO_PUBLIC_API_URL ?? "http://10.0.2.2:4000/api/v1";

export default function Index() {
  const [status, setStatus] = useState("Knocking on the gates…");
  useEffect(() => {
    fetch(`${API}/health`).then((r) => r.json() as Promise<ApiResponse<Health>>)
      .then((b) => setStatus(b.success ? "The guild hall is open (API online)" : "API error"))
      .catch(() => setStatus("The guild hall is closed (API offline)"));
  }, []);
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 }}>
      <Text style={{ color: "#D6AE62", fontSize: 32, fontWeight: "700" }}>Habit RPG</Text>
      <Text style={{ color: "#A7A9B2" }}>Your Life. Your Adventure.</Text>
      <Text style={{ color: "#4DAA83" }}>{status}</Text>
    </View>
  );
}
