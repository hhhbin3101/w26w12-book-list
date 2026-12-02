export interface Book {
    id: string;
    createdAt: string;
    userId: string;
    title: string;
    author: string;
    rating: number;
    quote: string;
    review: string | null;
    imageUrl: string | null;
}

export interface CreateBookRequest {
    userId: string;
    title: string;
    author: string;
    rating: number;
    quote: string;
    review?: string | null;
    imageUrl?: string | null;
}

export interface UpdateBookRequest {
    title: string;
    author: string;
    rating: number;
    quote: string;
    review?: string | null;
    imageUrl?: string | null;
}