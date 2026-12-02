import type { Route } from "./+types/list";
import { useLoaderData, useNavigate, redirect } from "react-router";
import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import { uploadBookImage } from "../lib/uploadImage";
import { useAuthStore } from "../store/useAuthStore";
import type { Book } from "../types/book";

export function meta({ }: Route.MetaArgs) {
  return [
    { title: "나만의 독서 기록장" },
    { name: "description", content: "인상 깊은 문장과 서평을 남기는 독서 기록장" },
  ];
}

export async function clientLoader() {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.user) {
    throw redirect("/login");
  }

  return { initialUser: session.user };
}

// Supabase DB 행(snake_case) -> 프론트엔드 Book 타입(camelCase) 변환
interface BookRow {
  id: string;
  user_id: string;
  title: string;
  author: string;
  rating: number;
  quote: string;
  review: string | null;
  image_url: string | null;
  created_at: string;
}

function mapRowToBook(row: BookRow): Book {
  return {
    id: String(row.id),
    userId: row.user_id,
    title: row.title,
    author: row.author,
    rating: Number(row.rating),
    quote: row.quote,
    review: row.review,
    imageUrl: row.image_url,
    createdAt: row.created_at,
  };
}

// 표지 이미지가 없는 책에 사용할 포근한 아이보리·베이지 톤 가상 북커버
const BOOK_COVER_STYLES = [
  "from-[#F3ECE1] via-[#E8DEC8] to-[#D6C5A9]",
  "from-[#EFE6DC] via-[#E2D3C3] to-[#CCB69E]",
  "from-[#F5EFE6] via-[#E9DFCE] to-[#D7C7AE]",
  "from-[#ECE3DA] via-[#DFD1C3] to-[#C8B49F]",
  "from-[#F2EBE0] via-[#E4D8C5] to-[#CEBEA4]",
];

// 북 타워에 쌓이는 따뜻한 베이지·우드·카라멜 양장본 책등 스타일
const SPINE_STYLES = [
  {
    bg: "from-[#9C7E63] via-[#886B51] to-[#725740]",
    band: "bg-[#F7F1E7]/85",
    text: "text-[#FAF6F0]",
  },
  {
    bg: "from-[#DFCBB3] via-[#D1B99D] to-[#BC9F80]",
    band: "bg-[#FAF6F0]/90",
    text: "text-[#3B3127]",
  },
  {
    bg: "from-[#B89B7E] via-[#A68769] to-[#8F7154]",
    band: "bg-[#F7F1E7]/85",
    text: "text-[#FAF6F0]",
  },
  {
    bg: "from-[#C69C82] via-[#B4886D] to-[#9B7056]",
    band: "bg-[#FAF4EE]/85",
    text: "text-[#FAF6F0]",
  },
  {
    bg: "from-[#E6D9C6] via-[#D8C7AF] to-[#C3AF93]",
    band: "bg-[#FCF9F4]/90",
    text: "text-[#3B3127]",
  },
];

// 높이 마일스톤 정의
const HEIGHT_MILESTONES = [
  { cm: 10, label: "머그컵 높이 돌파 ☕" },
  { cm: 30, label: "책상 스탠드 높이 도달 💡" },
  { cm: 60, label: "창틀 높이 돌파 🪟" },
  { cm: 100, label: "작은 책장 한 칸 완성 📚" },
];

export default function BookList() {
  const { initialUser } = useLoaderData<typeof clientLoader>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { user, setUser, logout } = useAuthStore();
  const currentUser = user ?? initialUser;

  useEffect(() => {
    setUser(initialUser);
  }, [initialUser, setUser]);

  // 등록 폼 상태
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [rating, setRating] = useState(5);
  const [quote, setQuote] = useState("");
  const [review, setReview] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageUrlInput, setImageUrlInput] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // 수정 모달 상태
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editAuthor, setEditAuthor] = useState("");
  const [editRating, setEditRating] = useState(5);
  const [editQuote, setEditQuote] = useState("");
  const [editReview, setEditReview] = useState("");
  const [editImageFile, setEditImageFile] = useState<File | null>(null);
  const [editPreviewUrl, setEditPreviewUrl] = useState<string | null>(null);
  const [editImageUrlInput, setEditImageUrlInput] = useState("");

  // 상세 모달 / 검색·정렬 / 깨진 이미지 방어 / 스크롤 ref
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [bookSearch, setBookSearch] = useState("");
  const [bookSort, setBookSort] = useState<"recent" | "rating">("recent");
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const shelfScrollRef = useRef<HTMLDivElement | null>(null);
  const towerScrollRef = useRef<HTMLDivElement | null>(null);

  // 1. TanStack Query + Supabase: 독서 기록 목록 조회
  const { data: books = [], isLoading } = useQuery({
    queryKey: ["books", currentUser.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("books")
        .select("*")
        .eq("user_id", currentUser.id)
        .order("created_at", { ascending: true });

      if (error) throw error;
      return ((data as BookRow[]) ?? []).map(mapRowToBook);
    },
  });

  // 책이 추가되거나 로드될 때 북 타워 꼭대기(최신 책)가 보이도록 스크롤
  useEffect(() => {
    if (towerScrollRef.current) {
      towerScrollRef.current.scrollTop = 0;
    }
  }, [books.length]);

  // 2. TanStack Query + Supabase: 독서 기록 등록
  const createMutation = useMutation({
    mutationFn: async () => {
      const uploadedImageUrl = imageFile
        ? await uploadBookImage(imageFile, currentUser.id)
        : imageUrlInput.trim() || null;

      const { data, error } = await supabase
        .from("books")
        .insert({
          user_id: currentUser.id,
          title: title.trim(),
          author: author.trim(),
          rating: Number(rating),
          quote: quote.trim(),
          review: review.trim() || null,
          image_url: uploadedImageUrl,
        })
        .select()
        .single();

      if (error) throw error;
      return mapRowToBook(data as BookRow);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["books"] });
      setTitle("");
      setAuthor("");
      setRating(5);
      setQuote("");
      setReview("");
      setImageFile(null);
      setPreviewUrl(null);
      setImageUrlInput("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    onError: (err: any) => {
      console.error("독서 기록 등록 실패:", err);
      alert(err.message || "등록에 실패했습니다.");
    },
  });

  // 3. TanStack Query + Supabase: 독서 기록 수정
  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editingBook) return;

      const finalImageUrl = editImageFile
        ? await uploadBookImage(editImageFile, currentUser.id)
        : editImageUrlInput.trim() || null;

      const { data, error } = await supabase
        .from("books")
        .update({
          title: editTitle.trim(),
          author: editAuthor.trim(),
          rating: Number(editRating),
          quote: editQuote.trim(),
          review: editReview.trim() || null,
          image_url: finalImageUrl,
        })
        .eq("id", editingBook.id)
        .eq("user_id", currentUser.id)
        .select()
        .single();

      if (error) throw error;
      return mapRowToBook(data as BookRow);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["books"] });
      closeEditModal();
    },
    onError: (err: any) => {
      console.error("독서 기록 수정 실패:", err);
      alert(err.message || "수정에 실패했습니다.");
    },
  });

  // 4. TanStack Query + Supabase: 독서 기록 삭제
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("books")
        .delete()
        .eq("id", id)
        .eq("user_id", currentUser.id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["books"] });
    },
    onError: (err: any) => {
      console.error("삭제 실패:", err);
      alert(err.message || "삭제 중 오류가 발생했습니다.");
    },
  });

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setImageFile(file);
    setPreviewUrl(file ? URL.createObjectURL(file) : null);
    if (file) setImageUrlInput("");
  };

  const handleEditFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setEditImageFile(file);
    if (file) {
      setEditPreviewUrl(URL.createObjectURL(file));
      setEditImageUrlInput("");
    }
  };

  const handleAddBook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !author.trim() || !quote.trim()) {
      alert("책 제목, 저자, 인상 깊은 문장은 필수입니다.");
      return;
    }
    createMutation.mutate();
  };

  const openEditModal = (book: Book) => {
    setEditingBook(book);
    setEditTitle(book.title);
    setEditAuthor(book.author);
    setEditRating(book.rating);
    setEditQuote(book.quote);
    setEditReview(book.review || "");
    setEditImageFile(null);
    setEditPreviewUrl(book.imageUrl || null);
    setEditImageUrlInput(book.imageUrl || "");
  };

  const closeEditModal = () => {
    setEditingBook(null);
    setEditImageFile(null);
    setEditPreviewUrl(null);
    setEditImageUrlInput("");
  };

  const handleUpdateBook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTitle.trim() || !editAuthor.trim() || !editQuote.trim()) {
      alert("책 제목, 저자, 인상 깊은 문장은 필수입니다.");
      return;
    }
    updateMutation.mutate();
  };

  const handleDeleteBook = (id: string, bookTitle: string) => {
    if (!confirm(`'${bookTitle}' 기록을 삭제하시겠습니까?`)) return false;
    deleteMutation.mutate(id);
    return true;
  };

  const activePreviewUrl = previewUrl || imageUrlInput.trim() || null;
  const activeEditPreviewUrl = editPreviewUrl || editImageUrlInput.trim() || null;

  // 검색 및 정렬된 책장 목록
  const bookCount = books.length;
  const visibleBooks = [...books]
    .filter((book) =>
      `${book.title} ${book.author}`
        .toLocaleLowerCase()
        .includes(bookSearch.trim().toLocaleLowerCase())
    )
    .sort((a, b) => {
      if (bookSort === "rating") return Number(b.rating) - Number(a.rating);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  // 책 두께(cm) 계산: 기본 2.6cm + 감상평이 있으면 +0.4cm
  const getBookThicknessCm = (book: Book) =>
    book.review?.trim() ? 3.0 : 2.6;

  const totalTowerCm = books.reduce(
    (sum, book) => sum + getBookThicknessCm(book),
    0
  );

  // 다음 목표 마일스톤 계산
  const nextMilestone =
    HEIGHT_MILESTONES.find((m) => totalTowerCm < m.cm) ||
    HEIGHT_MILESTONES[HEIGHT_MILESTONES.length - 1];
  const remainingCm = Math.max(0, nextMilestone.cm - totalTowerCm);

  // 책장 좌우 넘기기 핸들러
  const scrollShelf = (direction: "left" | "right") => {
    if (!shelfScrollRef.current) return;
    const distance = direction === "left" ? -320 : 320;
    shelfScrollRef.current.scrollBy({ left: distance, behavior: "smooth" });
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#3B332B]">
      {/* 상단 헤더 */}
      <header className="border-b border-[#E6DDD0] bg-[#FDFBF7]/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FDFBF7]">
              <img src="/favicon.svg?v=2" alt="로고" className="h-9 w-9" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#332B24]">
                나만의 독서 기록장
              </h1>
              <p className="text-xs text-[#7D7062]">
                한 권씩 쌓인 문장과 여운을 차곡차곡 모으는 공간
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="rounded-full border border-[#E0D4C3] bg-[#F4EDE2] px-3 py-1.5 font-medium text-[#635343]">
              ☕ {currentUser.email}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-xl border border-[#DFD5C7] bg-white px-3 py-1.5 font-medium text-[#66594C] transition hover:bg-[#F3ECE1]"
            >
              로그아웃
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-6">
        {/* 독서 기록 추가 폼 */}
        <section className="mb-6 rounded-3xl border border-[#E6DDD0] bg-[#FDFBF7] p-5 shadow-xs">
          <h2 className="mb-3 flex items-center gap-2 text-md font-semibold text-[#332B24]">
            <span>✍️</span> 새 독서 기록 남기기
          </h2>
          <form onSubmit={handleAddBook} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                placeholder="책 제목"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded-xl border border-[#DFD5C7] bg-white px-3.5 py-2 text-sm placeholder-[#A69A8C] focus:border-[#9E8267] focus:outline-none"
                required
              />
              <input
                type="text"
                placeholder="저자"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                className="rounded-xl border border-[#DFD5C7] bg-white px-3.5 py-2 text-sm placeholder-[#A69A8C] focus:border-[#9E8267] focus:outline-none"
                required
              />
              <select
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
                className="rounded-xl border border-[#DFD5C7] bg-white px-3.5 py-2 text-sm text-[#3B332B] focus:border-[#9E8267] focus:outline-none"
              >
                <option value={5}>⭐⭐⭐⭐⭐ (5점)</option>
                <option value={4}>⭐⭐⭐⭐ (4점)</option>
                <option value={3}>⭐⭐⭐ (3점)</option>
                <option value={2}>⭐⭐ (2점)</option>
                <option value={1}>⭐ (1점)</option>
              </select>
            </div>

            <input
              type="text"
              placeholder="인상 깊은 문장"
              value={quote}
              onChange={(e) => setQuote(e.target.value)}
              className="w-full rounded-xl border border-[#DFD5C7] bg-white px-3.5 py-2 text-sm placeholder-[#A69A8C] focus:border-[#9E8267] focus:outline-none"
              required
            />

            <input
              type="text"
              placeholder="짧은 감상평 (선택)"
              value={review}
              onChange={(e) => setReview(e.target.value)}
              className="w-full rounded-xl border border-[#DFD5C7] bg-white px-3.5 py-2 text-sm placeholder-[#A69A8C] focus:border-[#9E8267] focus:outline-none"
            />

            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-dashed border-[#D8CBB8] bg-[#F5EFE6] p-3 sm:flex-row sm:items-center">
              <div className="flex flex-1 items-center gap-3">
                {activePreviewUrl ? (
                  <img
                    src={activePreviewUrl}
                    alt="미리보기"
                    className="h-14 w-16 shrink-0 rounded-xl object-cover shadow-xs"
                  />
                ) : (
                  <div className="flex h-14 w-16 shrink-0 items-center justify-center whitespace-nowrap rounded-xl bg-[#E6DDD0] text-xs font-medium text-[#7D7062]">
                    사진 없음
                  </div>
                )}

                <div className="flex-1 space-y-1.5">
                  <label className="block text-xs font-medium text-[#52463A]">
                    책 표지 / 독서 인증샷 첨부 (선택)
                  </label>

                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="max-w-[140px] shrink-0 cursor-pointer truncate rounded-lg border border-[#D4C5B0] bg-[#EAE0D1] px-3 py-1.5 text-xs font-semibold text-[#544638] transition hover:bg-[#E0D3C0]"
                    >
                      {imageFile ? `📁 ${imageFile.name}` : "📁 파일 선택"}
                    </button>

                    <input
                      type="url"
                      placeholder="또는 이미지 주소(URL) 붙여넣기 (https://...)"
                      value={imageUrlInput}
                      onChange={(e) => {
                        setImageUrlInput(e.target.value);
                        if (e.target.value) {
                          setImageFile(null);
                          setPreviewUrl(null);
                          if (fileInputRef.current) fileInputRef.current.value = "";
                        }
                      }}
                      className="min-w-0 flex-1 rounded-lg border border-[#DFD5C7] bg-white px-3 py-1.5 text-xs placeholder-[#A69A8C] focus:border-[#9E8267] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={createMutation.isPending}
                className="shrink-0 rounded-xl bg-[#8C6D51] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#775B42] disabled:opacity-50"
              >
                {createMutation.isPending ? "책 쌓는 중..." : "책 쌓기 📚"}
              </button>
            </div>
          </form>
        </section>

        {/* 하단 12컬럼 분할: 좌측(나만의 북 타워 5칸) + 우측(가로 전시 책장 7칸) */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* [좌측] 나만의 북 타워 */}
          <section className="flex min-h-[520px] flex-col rounded-3xl border border-[#E6DDD0] bg-[#FDFBF7] p-6 shadow-xs lg:col-span-5">
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-[#EFE8DC] pb-3">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 text-lg font-bold text-[#332B24]">
                  <span>📚</span> 나만의 북 타워
                </h2>
                <p className="mt-0.5 text-xs text-[#7D7062]">
                  {totalTowerCm >= 100
                    ? "🎉 작은 책장 한 칸 높이를 가득 채웠어요!"
                    : `다음 목표(${nextMilestone.label})까지 ${remainingCm.toFixed(1)}cm`}
                </p>
              </div>
              <span className="shrink-0 whitespace-nowrap rounded-full bg-[#8C6D51] px-3.5 py-1 text-xs font-bold text-white shadow-2xs">
                {totalTowerCm.toFixed(1)} cm
              </span>
            </div>

            {/* 스크롤 가능한 밝은 북 타워 무대 */}
            <div
              ref={towerScrollRef}
              className="relative flex h-[400px] flex-col overflow-y-auto rounded-2xl border border-[#E8DFD2] bg-gradient-to-b from-[#FAF7F2] via-[#F7F2EA] to-[#F2EAE0] shadow-inner"
            >
              {/* 상단 스크롤 안내 */}
              <div className="sticky top-0 z-30 flex items-center justify-between border-b border-[#EFE6D8] bg-[#FAF7F2]/90 px-4 py-2 text-[11px] text-[#7D7062] backdrop-blur-xs">
                <span>↕ 위아래로 스크롤하여 쌓인 책 보기</span>
                <span className="font-semibold text-[#6E5641]">
                  누적 {totalTowerCm.toFixed(1)} cm
                </span>
              </div>

              {bookCount === 0 ? (
                <div className="my-auto flex flex-col items-center px-4 py-12 text-center">
                  <div className="mb-2 text-4xl">📖</div>
                  <p className="text-sm font-bold text-[#4D4135]">
                    아직 쌓인 책이 없어요 (0.0 cm)
                  </p>
                  <p className="mt-1 text-xs text-[#7D7062]">
                    책을 기록할 때마다 한 권씩 차곡차곡 쌓여 올라갑니다
                  </p>
                </div>
              ) : (
                <div className="mt-auto flex flex-col items-center px-4 pt-8 pb-3">
                  {/* 타워 꼭대기 높이 배지 */}
                  <div className="mb-3 flex flex-col items-center">
                    <span className="rounded-full border border-[#E5D9C7] bg-white px-3 py-1 text-[11px] font-bold text-[#6E5641] shadow-2xs">
                      ✨ 현재 높이 {totalTowerCm.toFixed(1)}cm
                    </span>
                    <div className="h-3 w-[1.5px] bg-[#D1C3AF]" />
                  </div>

                  {/* 책 한 권씩 아래에서 위로 쌓기 */}
                  <div className="flex w-full flex-col-reverse items-center">
                    {books.map((book, idx) => {
                      const spine = SPINE_STYLES[idx % SPINE_STYLES.length];
                      const thickness = getBookThicknessCm(book);
                      const widthClass =
                        idx % 3 === 0
                          ? "w-52"
                          : idx % 3 === 1
                            ? "w-48"
                            : "w-56";
                      const offsetClass =
                        idx % 4 === 1
                          ? "-translate-x-1.5"
                          : idx % 4 === 3
                            ? "translate-x-1.5"
                            : "";

                      return (
                        <button
                          key={book.id}
                          type="button"
                          onClick={() => setSelectedBook(book)}
                          title={`${book.title} (${thickness.toFixed(1)}cm) - 클릭하여 상세 보기`}
                          className={`group relative ${widthClass} ${offsetClass} -mb-[1px] flex h-9 shrink-0 cursor-pointer items-center justify-between rounded-md border-y border-white/40 bg-gradient-to-r ${spine.bg} px-3 shadow-[0_3px_6px_rgba(58,46,35,0.16)] transition-transform duration-150 hover:z-20 hover:scale-105`}
                        >
                          {/* 왼쪽 책등 제본 띠 */}
                          <span
                            className={`h-5 w-1.5 shrink-0 rounded-xs ${spine.band}`}
                          />

                          {/* 책 제목 */}
                          <span
                            className={`mx-2 truncate text-xs font-bold tracking-tight ${spine.text}`}
                          >
                            {book.title}
                          </span>

                          {/* 오른쪽 두께(cm) 표기 */}
                          <span
                            className={`shrink-0 rounded px-1 py-0.5 text-[10px] font-semibold opacity-85 ${spine.text}`}
                          >
                            +{thickness.toFixed(1)}cm
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 바닥 테이블 받침 */}
              <div className="sticky bottom-0 z-30 flex h-7 shrink-0 items-center justify-between border-t border-[#DFD2BF] bg-gradient-to-b from-[#EFE5D6] to-[#E5D7C3] px-4 text-[10px] font-semibold text-[#665645]">
                <span>0.0 cm (시작점)</span>
                <span>📚 총 {bookCount}권 적층</span>
              </div>
            </div>

            {/* 하단 성장 마일스톤 바 */}
            <div className="mt-4 flex items-center justify-between rounded-2xl border border-[#EAE0D0] bg-[#F5EFE6] p-3 text-xs text-[#594B3E]">
              <span>☕ 10cm</span>
              <span>💡 30cm</span>
              <span>🪟 60cm</span>
              <span>📚 100cm</span>
            </div>
          </section>

          {/* [우측] 옆으로 넘기며 꺼내 보는 전시 책장 */}
          <section className="flex min-h-[520px] min-w-0 flex-col rounded-3xl border border-[#E6DDD0] bg-[#FDFBF7] p-6 shadow-xs lg:col-span-7">
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#EFE8DC] pb-3">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold text-[#332B24]">
                  <span>🏛️</span> 나만의 전시 책장
                </h2>
                <p className="mt-0.5 text-xs text-[#7D7062]">
                  책을 옆으로 넘기고, 표지를 눌러 책장에서 꺼내 보세요
                </p>
              </div>
              <span className="shrink-0 whitespace-nowrap rounded-full bg-[#F1E8DA] px-3 py-1 text-xs font-semibold text-[#6E5641]">
                총 {books.length}권
              </span>
            </div>

            {/* 검색 · 정렬 · 책장 좌우 넘기기 컨트롤 */}
            {books.length > 0 && (
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <div className="relative min-w-[160px] flex-1">
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xs text-[#9C8E7E]">
                    🔎
                  </span>
                  <input
                    type="search"
                    value={bookSearch}
                    onChange={(e) => setBookSearch(e.target.value)}
                    placeholder="제목, 저자 검색..."
                    className="w-full rounded-xl border border-[#DFD5C7] bg-white py-1.5 pr-3 pl-8 text-xs text-[#3B332B] placeholder-[#A69A8C] focus:border-[#9E8267] focus:outline-none"
                  />
                </div>

                <select
                  value={bookSort}
                  onChange={(e) =>
                    setBookSort(e.target.value as "recent" | "rating")
                  }
                  className="shrink-0 rounded-xl border border-[#DFD5C7] bg-white px-2.5 py-1.5 text-xs text-[#594B3E] focus:border-[#9E8267] focus:outline-none"
                >
                  <option value="recent">최근 기록순</option>
                  <option value="rating">별점 높은 순</option>
                </select>

                {/* 책장 좌우 넘기기 화살표 */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => scrollShelf("left")}
                    aria-label="이전 책 보기"
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#DFD5C7] bg-white text-sm font-bold text-[#594B3E] transition hover:bg-[#F4EDE2]"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollShelf("right")}
                    aria-label="다음 책 보기"
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#DFD5C7] bg-white text-sm font-bold text-[#594B3E] transition hover:bg-[#F4EDE2]"
                  >
                    ›
                  </button>
                </div>
              </div>
            )}

            {isLoading ? (
              <div className="flex flex-1 items-center justify-center py-16 text-center text-[#7D7062]">
                책장을 정돈하는 중입니다...
              </div>
            ) : books.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-[#D8CBB8] bg-[#FAF7F2] py-16 text-center text-[#7D7062]">
                아직 책장에 꽂힌 책이 없습니다.
                <span className="mt-1 text-xs text-[#9C8E7E]">
                  첫 책을 등록하고 나만의 책장에 전시해 보세요!
                </span>
              </div>
            ) : visibleBooks.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-[#D8CBB8] bg-[#FAF7F2] py-16 text-center text-[#7D7062]">
                검색 조건에 맞는 책이 없습니다.
              </div>
            ) : (
              /* 웜 베이지 우드 책장 선반 컨테이너 */
              <div className="flex flex-1 flex-col justify-between rounded-2xl border border-[#E5DAC8] bg-[#F5EFE6] p-4 shadow-inner">
                {/* 가로 슬라이드 책 전시 영역 */}
                <div
                  ref={shelfScrollRef}
                  className="flex snap-x snap-mandatory gap-4 overflow-x-auto px-1 pt-4 pb-3 scroll-smooth"
                >
                  {visibleBooks.map((book, idx) => {
                    const hasValidImage =
                      Boolean(book.imageUrl) && !brokenImages[book.id];

                    return (
                      <article
                        key={book.id}
                        className="group flex w-44 shrink-0 snap-start flex-col"
                      >
                        {/* 책장에서 앞으로 쏙 빠져나오는 표지 카드 */}
                        <button
                          type="button"
                          onClick={() => setSelectedBook(book)}
                          className="relative block w-full text-left focus:outline-none"
                        >
                          <div className="relative aspect-[3/4] w-full overflow-hidden rounded-r-xl rounded-l-sm border border-[#D8CCBA] bg-white shadow-[4px_6px_12px_rgba(58,46,35,0.14)] transition-all duration-300 group-hover:-translate-y-3 group-hover:-rotate-1 group-hover:shadow-[8px_14px_20px_rgba(58,46,35,0.22)]">
                            {/* 왼쪽 책등 제본선 디테일 */}
                            <div className="pointer-events-none absolute inset-y-0 left-0 z-20 w-2 bg-gradient-to-r from-black/15 via-white/35 to-transparent" />

                            {hasValidImage ? (
                              <img
                                src={book.imageUrl!}
                                alt={`${book.title} 표지`}
                                onError={() =>
                                  setBrokenImages((prev) => ({
                                    ...prev,
                                    [book.id]: true,
                                  }))
                                }
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            ) : (
                              /* 꽃무늬 기호 없는 깔끔한 아이보리·베이지 북커버 */
                              <div
                                className={`flex h-full w-full flex-col items-center justify-center bg-gradient-to-br ${BOOK_COVER_STYLES[
                                  idx % BOOK_COVER_STYLES.length
                                  ]
                                  } px-4 py-5 text-center`}
                              >
                                <span className="line-clamp-3 break-keep text-sm font-bold leading-relaxed text-[#3F352B]">
                                  {book.title}
                                </span>
                                <span className="my-3 h-px w-8 bg-[#7D6C5A]/45" />
                                <span className="line-clamp-1 text-[11px] font-medium text-[#6B5B4B]">
                                  {book.author}
                                </span>
                              </div>
                            )}

                            {/* 평점 배지 */}
                            <span className="absolute top-2 right-2 rounded-full bg-[#C88E3C]/95 px-2 py-0.5 text-[10px] font-bold text-white shadow-2xs">
                              ★ {Number(book.rating).toFixed(1)}
                            </span>

                            {/* 호버 시 '꺼내 보기' 안내 오버레이 */}
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#2E261F]/80 via-[#2E261F]/40 to-transparent p-2.5 text-center opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                              <span className="rounded-full bg-[#FDFBF7]/95 px-2.5 py-1 text-[10px] font-bold text-[#3B332B] shadow-xs">
                                📖 책 꺼내 보기
                              </span>
                            </div>
                          </div>
                        </button>

                        {/* 책 아래 정보 & 수정/삭제 버튼 */}
                        <div className="mt-2.5 px-0.5">
                          <h3
                            onClick={() => setSelectedBook(book)}
                            className="cursor-pointer truncate text-sm font-bold text-[#332B24] hover:text-[#7A5E45]"
                          >
                            {book.title}
                          </h3>
                          <p className="truncate text-[11px] text-[#7D7062]">
                            {book.author}
                          </p>
                          <div className="mt-1.5 flex items-center justify-between border-t border-[#E5DAC8] pt-1.5 text-[10px] text-[#968877]">
                            <span>
                              {new Date(book.createdAt).toLocaleDateString(
                                "ko-KR"
                              )}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openEditModal(book)}
                                className="font-semibold text-[#6E5641] hover:text-[#332B24]"
                              >
                                수정
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteBook(book.id, book.title)
                                }
                                className="font-semibold text-[#B85D55] hover:text-[#94423B]"
                              >
                                삭제
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* 입체 웜 베이지 우드 책장 선반 판자 */}
                <div className="mt-1">
                  <div className="h-3.5 w-full rounded-t-md bg-gradient-to-b from-[#E2D1B9] to-[#CEB89B] shadow-sm" />
                  <div className="h-2 w-full rounded-b-lg bg-[#B89F80]" />
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      {/* 책 상세 기록 모달 */}
      {selectedBook && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#2E261F]/45 px-4 py-6 backdrop-blur-xs"
          onClick={() => setSelectedBook(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[#E6DDD0] bg-[#FDFBF7] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-5 flex items-center justify-between">
              <p className="text-sm font-semibold text-[#7A5E45]">
                📖 책장에서 꺼내 본 이야기
              </p>
              <button
                type="button"
                onClick={() => setSelectedBook(null)}
                className="rounded-full px-2.5 py-1 text-sm text-[#968877] transition hover:bg-[#F3ECE1] hover:text-[#332B24]"
              >
                ✕
              </button>
            </div>

            <div className="grid gap-5 sm:grid-cols-[170px_1fr]">
              <div className="mx-auto w-36 sm:w-full">
                <div className="aspect-[3/4] overflow-hidden rounded-2xl border border-[#DFD5C7] bg-[#EFE6D8] shadow-md">
                  {selectedBook.imageUrl && !brokenImages[selectedBook.id] ? (
                    <img
                      src={selectedBook.imageUrl}
                      alt={`${selectedBook.title} 표지`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div
                      className={`flex h-full w-full flex-col items-center justify-center bg-gradient-to-br ${BOOK_COVER_STYLES[
                        Math.max(
                          0,
                          books.findIndex((b) => b.id === selectedBook.id)
                        ) % BOOK_COVER_STYLES.length
                        ]
                        } px-4 text-center`}
                    >
                      <span className="break-keep text-sm font-bold leading-relaxed text-[#3F352B]">
                        {selectedBook.title}
                      </span>
                      <span className="my-2.5 h-px w-8 bg-[#7D6C5A]/45" />
                      <span className="text-xs font-medium text-[#6B5B4B]">
                        {selectedBook.author}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="min-w-0">
                <h3 className="break-keep text-xl font-bold text-[#332B24]">
                  {selectedBook.title}
                </h3>
                <p className="mt-1 text-sm text-[#7D7062]">
                  {selectedBook.author}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#F4E9D6] px-3 py-1 text-xs font-bold text-[#9C7238]">
                    ★ {Number(selectedBook.rating).toFixed(1)} / 5.0
                  </span>
                  <span className="text-xs text-[#968877]">
                    {new Date(selectedBook.createdAt).toLocaleDateString("ko-KR")}
                  </span>
                </div>

                <div className="mt-4 rounded-2xl border border-[#E6DAC8] bg-[#F7F1E7] p-4">
                  <p className="mb-1.5 text-xs font-semibold text-[#7A5E45]">
                    마음에 남은 문장
                  </p>
                  <blockquote className="whitespace-pre-wrap break-keep text-sm leading-relaxed text-[#453B31]">
                    “{selectedBook.quote}”
                  </blockquote>
                </div>

                <div className="mt-3 rounded-2xl bg-[#F2ECE1] p-4">
                  <p className="mb-1.5 text-xs font-semibold text-[#6E5641]">
                    나의 감상
                  </p>
                  <p className="whitespace-pre-wrap break-keep text-sm leading-relaxed text-[#594B3E]">
                    {selectedBook.review?.trim() ||
                      "아직 작성된 감상평이 없습니다."}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-[#EFE8DC] pt-4">
              <button
                type="button"
                onClick={() => {
                  const bookToEdit = selectedBook;
                  setSelectedBook(null);
                  openEditModal(bookToEdit);
                }}
                className="rounded-xl border border-[#DFD5C7] bg-white px-4 py-2 text-sm font-medium text-[#594B3E] transition hover:bg-[#F3ECE1]"
              >
                기록 수정
              </button>
              <button
                type="button"
                onClick={() => {
                  if (handleDeleteBook(selectedBook.id, selectedBook.title)) {
                    setSelectedBook(null);
                  }
                }}
                className="rounded-xl bg-[#B85D55] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#9E4942]"
              >
                기록 삭제
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 수정 모달 */}
      {editingBook && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2E261F]/45 px-4 backdrop-blur-xs"
          onClick={closeEditModal}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#E6DDD0] bg-[#FDFBF7] p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#332B24]">
                ✍️ 독서 기록 수정
              </h3>
              <button
                type="button"
                onClick={closeEditModal}
                className="text-sm text-[#968877] hover:text-[#332B24]"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleUpdateBook} className="space-y-4">
              <div className="flex items-center gap-4 rounded-2xl border border-[#E6DDD0] bg-[#F5EFE6] p-3">
                {activeEditPreviewUrl ? (
                  <img
                    src={activeEditPreviewUrl}
                    alt="표지 미리보기"
                    className="h-14 w-16 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-16 shrink-0 items-center justify-center whitespace-nowrap rounded-xl bg-[#E6DDD0] text-xs text-[#7D7062]">
                    사진 없음
                  </div>
                )}

                <div className="flex-1 space-y-1.5">
                  <span className="block text-xs font-medium text-[#52463A]">
                    사진 변경 (선택)
                  </span>

                  <div className="flex items-center gap-2">
                    <label className="max-w-[140px] shrink-0 cursor-pointer truncate rounded-lg border border-[#D4C5B0] bg-[#EAE0D1] px-3 py-1.5 text-xs font-semibold text-[#544638] transition hover:bg-[#E0D3C0]">
                      {editImageFile ? `📁 ${editImageFile.name}` : "📁 파일 선택"}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleEditFileChange}
                        className="hidden"
                      />
                    </label>

                    <input
                      type="url"
                      placeholder="또는 이미지 주소(URL) 입력 (비우면 삭제)"
                      value={editImageUrlInput}
                      onChange={(e) => {
                        setEditImageUrlInput(e.target.value);
                        setEditImageFile(null);
                        setEditPreviewUrl(null);
                      }}
                      className="min-w-0 flex-1 rounded-lg border border-[#DFD5C7] bg-white px-3 py-1.5 text-xs placeholder-[#A69A8C] focus:border-[#9E8267] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#52463A]">
                    책 제목
                  </label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full rounded-xl border border-[#DFD5C7] bg-white px-3 py-2 text-sm focus:border-[#9E8267] focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#52463A]">
                    저자
                  </label>
                  <input
                    type="text"
                    value={editAuthor}
                    onChange={(e) => setEditAuthor(e.target.value)}
                    className="w-full rounded-xl border border-[#DFD5C7] bg-white px-3 py-2 text-sm focus:border-[#9E8267] focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#52463A]">
                  평점
                </label>
                <select
                  value={editRating}
                  onChange={(e) => setEditRating(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#DFD5C7] bg-white px-3 py-2 text-sm focus:border-[#9E8267] focus:outline-none"
                >
                  <option value={5}>⭐⭐⭐⭐⭐ (5점)</option>
                  <option value={4}>⭐⭐⭐⭐ (4점)</option>
                  <option value={3}>⭐⭐⭐ (3점)</option>
                  <option value={2}>⭐⭐ (2점)</option>
                  <option value={1}>⭐ (1점)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#52463A]">
                  인상 깊은 문장
                </label>
                <textarea
                  rows={3}
                  value={editQuote}
                  onChange={(e) => setEditQuote(e.target.value)}
                  className="w-full rounded-xl border border-[#DFD5C7] bg-white p-3 text-sm focus:border-[#9E8267] focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#52463A]">
                  감상평
                </label>
                <textarea
                  rows={3}
                  value={editReview}
                  onChange={(e) => setEditReview(e.target.value)}
                  className="w-full rounded-xl border border-[#DFD5C7] bg-white p-3 text-sm focus:border-[#9E8267] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeEditModal}
                  className="rounded-xl border border-[#DFD5C7] bg-white px-4 py-2 text-sm font-medium text-[#594B3E] hover:bg-[#F3ECE1]"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={updateMutation.isPending}
                  className="rounded-xl bg-[#8C6D51] px-5 py-2 text-sm font-semibold text-white hover:bg-[#775B42] disabled:opacity-50"
                >
                  {updateMutation.isPending ? "저장 중..." : "수정 완료"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}