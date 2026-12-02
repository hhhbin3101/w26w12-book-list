import type { Route } from "./+types/login";
import { useState } from "react";
import { useNavigate } from "react-router";
import { supabase } from "../lib/supabase";
import { useAuthStore } from "../store/useAuthStore";

export function meta({ }: Route.MetaArgs) {
    return [
        { title: "로그인 | 나만의 독서 기록장" },
        { name: "description", content: "나만의 독서 기록장 로그인 및 회원가입" },
    ];
}

export default function LoginPage() {
    const navigate = useNavigate();
    const setUser = useAuthStore((state) => state.setUser);

    const [isSignUp, setIsSignUp] = useState(false);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const handleAuth = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMsg(null);
        setLoading(true);

        try {
            if (isSignUp) {
                const { data, error } = await supabase.auth.signUp({
                    email: email.trim(),
                    password,
                });
                if (error) throw error;

                setUser(data.user);
                alert("회원가입이 완료되었습니다! 서재로 이동합니다.");
                navigate("/");
            } else {
                const { data, error } = await supabase.auth.signInWithPassword({
                    email: email.trim(),
                    password,
                });
                if (error) throw error;

                setUser(data.user);
                navigate("/");
            }
        } catch (err: any) {
            setErrorMsg(err.message || "인증 처리 중 오류가 발생했습니다.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="flex min-h-screen items-center justify-center bg-[#F6F4EE] px-4 text-[#2F3A2F]">
            <div className="w-full max-w-md rounded-3xl border border-[#DCE3D8] bg-[#FCFBF7] p-8 shadow-sm">
                <div className="mb-6 text-center">
                    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E4ECE1] text-2xl">
                        🌱
                    </div>
                    <h1 className="text-2xl font-bold tracking-tight text-[#2C3A2E]">
                        나만의 독서 기록장
                    </h1>
                    <p className="mt-2 text-sm text-[#687769]">
                        {isSignUp
                            ? "새 계정을 만들고 이야기의 새싹을 틔워보세요."
                            : "로그인하여 나의 작은 서재를 열어보세요."}
                    </p>
                </div>

                <form onSubmit={handleAuth} className="space-y-4">
                    <div>
                        <label className="mb-1.5 block text-sm font-medium text-[#465647]">
                            이메일
                        </label>
                        <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="example@email.com"
                            className="w-full rounded-xl border border-[#D4DDD0] bg-white px-3.5 py-2.5 text-sm text-[#2F3A2F] placeholder-[#9BA89B] focus:border-[#6A8A6D] focus:outline-none focus:ring-2 focus:ring-[#6A8A6D]/20"
                            required
                        />
                    </div>

                    <div>
                        <label className="mb-1.5 block text-sm font-medium text-[#465647]">
                            비밀번호
                        </label>
                        <input
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="6자 이상 입력해 주세요"
                            minLength={6}
                            className="w-full rounded-xl border border-[#D4DDD0] bg-white px-3.5 py-2.5 text-sm text-[#2F3A2F] placeholder-[#9BA89B] focus:border-[#6A8A6D] focus:outline-none focus:ring-2 focus:ring-[#6A8A6D]/20"
                            required
                        />
                    </div>

                    {errorMsg && (
                        <div className="rounded-xl bg-[#F9EAE8] p-3 text-xs font-medium text-[#A84A42]">
                            {errorMsg}
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full rounded-xl bg-[#5F7F63] py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#506D54] disabled:opacity-50"
                    >
                        {loading
                            ? "처리 중..."
                            : isSignUp
                                ? "회원가입하고 시작하기"
                                : "서재 입장하기"}
                    </button>
                </form>

                <div className="mt-6 border-t border-[#E6ECE2] pt-4 text-center text-sm text-[#687769]">
                    {isSignUp ? "이미 계정이 있으신가요?" : "아직 계정이 없으신가요?"}{" "}
                    <button
                        type="button"
                        onClick={() => {
                            setIsSignUp(!isSignUp);
                            setErrorMsg(null);
                        }}
                        className="font-semibold text-[#4E6E52] underline underline-offset-4 hover:text-[#3A543E]"
                    >
                        {isSignUp ? "로그인하기" : "회원가입하기"}
                    </button>
                </div>
            </div>
        </div>
    );
}