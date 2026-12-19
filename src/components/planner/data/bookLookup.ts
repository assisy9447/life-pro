export interface BookLookupResult {
  title: string;
  author: string;
  isbn?: string;
  pageCount?: number;
  coverUrl?: string;
  fallbackCoverUrl?: string;
  source: "google" | "openlibrary" | "none";
}

interface GoogleBooksIndustryId {
  type?: string;
  identifier?: string;
}

interface GoogleBooksVolumeInfo {
  title?: string;
  authors?: string[];
  pageCount?: number;
  industryIdentifiers?: GoogleBooksIndustryId[];
  imageLinks?: {
    thumbnail?: string;
    smallThumbnail?: string;
  };
}

interface GoogleBooksItem {
  volumeInfo?: GoogleBooksVolumeInfo;
}

interface GoogleBooksResponse {
  totalItems?: number;
  items?: GoogleBooksItem[];
}

/**
 * Normalizes an ISBN-10 or ISBN-13 string (strips hyphens and spaces).
 * Returns the cleaned uppercase ISBN if valid, or null otherwise.
 */
export function normalizeIsbn(input: string): string | null {
  const cleaned = input.replace(/[\s-]+/g, "").toUpperCase();
  if (/^\d{13}$/.test(cleaned)) return cleaned;
  if (/^\d{9}[\dX]$/.test(cleaned)) return cleaned;
  return null;
}

/**
 * Upgrades http:// cover URLs to https:// to avoid mixed-content errors.
 * Rejects non-HTTPS schemes.
 */
export function upgradeToHttps(url?: string): string | undefined {
  if (!url || typeof url !== "string") return undefined;
  const trimmed = url.trim().replace(/^http:\/\//i, "https://");
  if (!/^https:\/\//i.test(trimmed)) return undefined;
  return trimmed;
}

/**
 * Builds the free Open Library Covers API URL for an ISBN.
 * `?default=false` makes Open Library return 404 when no cover exists so `onError` can fall back cleanly.
 */
export function getOpenLibraryCoverUrl(isbn?: string): string | undefined {
  if (!isbn) return undefined;
  const cleaned = normalizeIsbn(isbn);
  if (!cleaned) return undefined;
  return `https://covers.openlibrary.org/b/isbn/${cleaned}-L.jpg?default=false`;
}

function extractIsbn(
  identifiers?: GoogleBooksIndustryId[],
  fallback?: string | null,
): string | undefined {
  if (Array.isArray(identifiers)) {
    const isbn13 = identifiers.find((id) => id.type === "ISBN_13" && id.identifier);
    if (isbn13?.identifier) return normalizeIsbn(isbn13.identifier) ?? isbn13.identifier.trim();
    const isbn10 = identifiers.find((id) => id.type === "ISBN_10" && id.identifier);
    if (isbn10?.identifier) return normalizeIsbn(isbn10.identifier) ?? isbn10.identifier.trim();
  }
  return fallback ?? undefined;
}

/**
 * Free client-side book lookup using Google Books API with Open Library Covers fallback.
 * Uses zero AI tokens and requires no API key.
 */
export async function fetchBookDetails(query: string): Promise<BookLookupResult> {
  const trimmed = query.trim();
  if (!trimmed) {
    throw new Error("Enter a book title or a 10- or 13-digit ISBN.");
  }

  const detectedIsbn = normalizeIsbn(trimmed);
  const searchParam = detectedIsbn
    ? `isbn:${encodeURIComponent(detectedIsbn)}`
    : encodeURIComponent(trimmed);
  const endpoint = `https://www.googleapis.com/books/v1/volumes?q=${searchParam}&maxResults=5`;

  let resp: Response;
  try {
    resp = await fetch(endpoint);
  } catch {
    throw new Error("Network error while contacting Google Books. Check your connection and try again.");
  }

  if (resp.status === 429) {
    throw new Error("Google Books is temporarily busy. Wait a few seconds and try again.");
  }
  if (!resp.ok) {
    throw new Error(`Google Books lookup failed (${resp.status}). Please try again.`);
  }

  const data = (await resp.json()) as GoogleBooksResponse;
  const items = Array.isArray(data.items) ? data.items : [];
  if (items.length === 0) {
    throw new Error(
      detectedIsbn
        ? `No book found for ISBN ${detectedIsbn}. You can enter its details manually.`
        : `No book found for "${trimmed}". Try the ISBN or a more specific title.`,
    );
  }

  // Prefer an item that actually includes a cover image or matches the scanned ISBN.
  const chosen =
    items.find((item) => {
      const info = item.volumeInfo;
      if (!info?.title) return false;
      if (detectedIsbn) {
        const match = info.industryIdentifiers?.some(
          (id) => id.identifier && normalizeIsbn(id.identifier) === detectedIsbn,
        );
        return Boolean(match);
      }
      return Boolean(info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail);
    }) ?? items.find((item) => item.volumeInfo?.title);

  const info = chosen?.volumeInfo;
  if (!info?.title) {
    throw new Error("No readable book details were returned. Try another search or enter manually.");
  }

  const isbn = extractIsbn(info.industryIdentifiers, detectedIsbn);
  const googleCover = upgradeToHttps(info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail);
  const openLibraryCover = getOpenLibraryCoverUrl(isbn);

  const coverUrl = googleCover ?? openLibraryCover;
  const source: BookLookupResult["source"] = googleCover
    ? "google"
    : openLibraryCover
      ? "openlibrary"
      : "none";

  return {
    title: info.title.trim(),
    author:
      Array.isArray(info.authors) && info.authors.length > 0
        ? info.authors.join(", ").trim()
        : "Unknown",
    isbn,
    pageCount: typeof info.pageCount === "number" && info.pageCount > 0 ? info.pageCount : undefined,
    coverUrl,
    fallbackCoverUrl: googleCover ? openLibraryCover : undefined,
    source,
  };
}
