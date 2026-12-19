export interface BookLookupResult {
  title: string;
  author: string;
  isbn?: string;
  pageCount?: number;
  coverUrl?: string;
  fallbackCoverUrl?: string;
  source: "openlibrary" | "google" | "none";
}

interface OpenLibraryBookEntry {
  title?: string;
  authors?: Array<{ name?: string }>;
  number_of_pages?: number;
  identifiers?: {
    isbn_13?: string[];
    isbn_10?: string[];
  };
  cover?: {
    large?: string;
    medium?: string;
    small?: string;
  };
}

interface OpenLibrarySearchDoc {
  title?: string;
  author_name?: string[];
  number_of_pages_median?: number;
  isbn?: string[];
  cover_i?: number;
}

interface OpenLibrarySearchResponse {
  docs?: OpenLibrarySearchDoc[];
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

function extractGoogleIsbn(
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

async function fetchOpenLibraryByIsbn(isbn: string): Promise<BookLookupResult | null> {
  const endpoint = `https://openlibrary.org/api/books?bibkeys=ISBN:${encodeURIComponent(isbn)}&format=json&jscmd=data`;
  const resp = await fetch(endpoint);
  if (!resp.ok) return null;

  const data = (await resp.json()) as Record<string, OpenLibraryBookEntry | undefined>;
  const entry = data[`ISBN:${isbn}`];
  if (!entry?.title) return null;

  const extractedIsbn =
    (entry.identifiers?.isbn_13?.[0] && normalizeIsbn(entry.identifiers.isbn_13[0])) ||
    (entry.identifiers?.isbn_10?.[0] && normalizeIsbn(entry.identifiers.isbn_10[0])) ||
    isbn;

  const apiCover = upgradeToHttps(entry.cover?.large || entry.cover?.medium);
  const isbnCover = getOpenLibraryCoverUrl(extractedIsbn);
  const coverUrl = apiCover ?? isbnCover;
  const fallbackCoverUrl =
    apiCover && isbnCover && apiCover !== isbnCover ? isbnCover : undefined;

  const authorList = Array.isArray(entry.authors)
    ? entry.authors.map((a) => a.name?.trim()).filter(Boolean)
    : [];

  return {
    title: entry.title.trim(),
    author: authorList.length > 0 ? authorList.join(", ") : "Unknown",
    isbn: extractedIsbn,
    pageCount:
      typeof entry.number_of_pages === "number" && entry.number_of_pages > 0
        ? entry.number_of_pages
        : undefined,
    coverUrl,
    fallbackCoverUrl,
    source: coverUrl ? "openlibrary" : "none",
  };
}

async function fetchOpenLibraryByTitle(title: string): Promise<BookLookupResult | null> {
  const endpoint = `https://openlibrary.org/search.json?q=${encodeURIComponent(title)}&limit=1`;
  const resp = await fetch(endpoint);
  if (!resp.ok) return null;

  const data = (await resp.json()) as OpenLibrarySearchResponse;
  const doc = Array.isArray(data.docs) ? data.docs[0] : undefined;
  if (!doc?.title) return null;

  const rawIsbn = Array.isArray(doc.isbn) && doc.isbn.length > 0 ? doc.isbn[0] : undefined;
  const normalizedIsbn = rawIsbn ? normalizeIsbn(rawIsbn) ?? rawIsbn.trim() : undefined;
  const idCover =
    typeof doc.cover_i === "number" && doc.cover_i > 0
      ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
      : undefined;
  const isbnCover = getOpenLibraryCoverUrl(normalizedIsbn);
  const coverUrl = idCover ?? isbnCover;
  const fallbackCoverUrl =
    idCover && isbnCover && idCover !== isbnCover ? isbnCover : undefined;

  return {
    title: doc.title.trim(),
    author: doc.author_name?.[0]?.trim() || "Unknown",
    isbn: normalizedIsbn,
    pageCount:
      typeof doc.number_of_pages_median === "number" && doc.number_of_pages_median > 0
        ? doc.number_of_pages_median
        : undefined,
    coverUrl,
    fallbackCoverUrl,
    source: coverUrl ? "openlibrary" : "none",
  };
}

async function fetchGoogleBooksFallback(
  trimmed: string,
  detectedIsbn: string | null,
): Promise<BookLookupResult | null> {
  const searchParam = detectedIsbn
    ? `isbn:${encodeURIComponent(detectedIsbn)}`
    : encodeURIComponent(trimmed);
  const endpoint = `https://www.googleapis.com/books/v1/volumes?q=${searchParam}&maxResults=5`;

  const resp = await fetch(endpoint);
  if (!resp.ok) {
    // Gracefully swallow 429 quota errors or other non-OK statuses in fallback
    return null;
  }

  const data = (await resp.json()) as GoogleBooksResponse;
  const items = Array.isArray(data.items) ? data.items : [];
  if (items.length === 0) return null;

  const chosen =
    items.find((item) => {
      const info = item.volumeInfo;
      if (!info?.title) return false;
      if (detectedIsbn) {
        return Boolean(
          info.industryIdentifiers?.some(
            (id) => id.identifier && normalizeIsbn(id.identifier) === detectedIsbn,
          ),
        );
      }
      return Boolean(info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail);
    }) ?? items.find((item) => item.volumeInfo?.title);

  const info = chosen?.volumeInfo;
  if (!info?.title) return null;

  const isbn = extractGoogleIsbn(info.industryIdentifiers, detectedIsbn);
  const googleCover = upgradeToHttps(info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail);
  const openLibraryCover = getOpenLibraryCoverUrl(isbn);
  const coverUrl = googleCover ?? openLibraryCover;

  return {
    title: info.title.trim(),
    author:
      Array.isArray(info.authors) && info.authors.length > 0
        ? info.authors.join(", ").trim()
        : "Unknown",
    isbn,
    pageCount:
      typeof info.pageCount === "number" && info.pageCount > 0 ? info.pageCount : undefined,
    coverUrl,
    fallbackCoverUrl: googleCover ? openLibraryCover : undefined,
    source: googleCover ? "google" : openLibraryCover ? "openlibrary" : "none",
  };
}

/**
 * Free client-side book lookup using Open Library API as the primary source (no API key required).
 * Falls back to Google Books inside a try/catch so quota (429) or network errors never break the form.
 */
export async function fetchBookDetails(query: string): Promise<BookLookupResult> {
  const trimmed = query.trim();
  if (!trimmed) {
    throw new Error("Enter a book title or a 10- or 13-digit ISBN.");
  }

  const detectedIsbn = normalizeIsbn(trimmed);

  // 1. Primary source: Open Library API
  try {
    const openLibraryResult = detectedIsbn
      ? await fetchOpenLibraryByIsbn(detectedIsbn)
      : await fetchOpenLibraryByTitle(trimmed);
    if (openLibraryResult) {
      return openLibraryResult;
    }
  } catch {
    // Continue to optional fallback
  }

  // 2. Optional fallback: Google Books API (errors like 429 are swallowed safely)
  try {
    const googleResult = await fetchGoogleBooksFallback(trimmed, detectedIsbn);
    if (googleResult) {
      return googleResult;
    }
  } catch {
    // Swallow fallback errors so the form never breaks
  }

  throw new Error(
    detectedIsbn
      ? `No book found for ISBN ${detectedIsbn}. You can enter its details manually.`
      : `No book found for "${trimmed}". Try the ISBN or a more specific title.`,
  );
}
