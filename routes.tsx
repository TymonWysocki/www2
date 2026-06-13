import { useNavigate } from "react-router";
import { Play } from "lucide-react";

export function Home() {
  const navigate = useNavigate();

  return (
    <div className="size-full flex items-center justify-center bg-gradient-to-br from-green-900 via-green-700 to-emerald-800">
      <div className="text-center">
        <h1 className="text-7xl font-bold text-white mb-4 drop-shadow-lg">
          8 Ball Pool
        </h1>
        <p className="text-2xl text-green-100 mb-12">
          Zagraj w klasycznego bilarda lub tryb Chaos!
        </p>
        <button
          onClick={() => navigate("/mode-select")}
          className="group relative px-12 py-6 bg-yellow-500 hover:bg-yellow-400 text-green-900 font-bold text-2xl rounded-full shadow-2xl transition-all duration-300 hover:scale-110 active:scale-95"
        >
          <div className="flex items-center gap-4">
            <Play className="size-8 fill-green-900" />
            <span>GRAJ</span>
          </div>
        </button>
      </div>
    </div>
  );
}