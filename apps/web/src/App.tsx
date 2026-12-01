import { Route, Routes } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { ApiResponse, Health } from "@habit-rpg/shared";

const API = import.meta.env.VITE_API_URL ?? "http://localhost:4000/api/v1";

function Foundation() {
  const { data, isError } = useQuery({
    queryKey: ["health"],
    queryFn: async () => (await fetch(`${API}/health`)).json() as Promise<ApiResponse<Health>>,
    retry: false,
  });
  const online = data?.success === true;
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="font-display text-4xl text-gold">Habit RPG</h1>
      <p className="text-mist">Your Life. Your Adventure.</p>
      <p role="status" className={online ? "text-emerald" : "text-mist"}>
        {online ? "The guild hall is open (API online)" : isError ? "The guild hall is closed (API offline)" : "Knocking on the gates…"}
      </p>
    </main>
  );
}

export default function App() {
  return <Routes><Route path="*" element={<Foundation />} /></Routes>;
}
