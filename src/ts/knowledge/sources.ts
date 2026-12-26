import type { BookReference } from "../models/concerns/book_referenceable.js";
import { Livro } from "../models/livro.js";
import type { SourceReference } from "./types.js";

/**
 * Converts the internal `BookReference` (Portuguese-named fields, internal to
 * the models) to the public `SourceReference` shape (English-named fields per
 * SPEC §5.1).
 */
export function toSourceReference(ref: BookReference): SourceReference {
  return {
    bookId: ref.bookId,
    bookName: ref.livro,
    bookAbbreviation: ref.bookAbbreviation,
    page: ref.pagina,
    formatted: ref.formatted,
  };
}

/**
 * Converts a list of internal references to public source references.
 *
 * Empty input yields empty output, preserving the "no source" case explicitly
 * (never fabricating a source).
 */
export function toSourceReferences(refs: BookReference[]): SourceReference[] {
  return refs.map(toSourceReference);
}

/**
 * `livro_id` value the schema fills in when a record declares no book. It means
 * "not stated", so it is never published as provenance.
 */
const UNDECLARED_BOOK = "t20_eja";

/**
 * Every source of an entity.
 *
 * The remissive index is the authority (book **and** page). A record without an
 * index entry that declares its book in `livro_id` still yields that book, with
 * no `page`: the page is unknown and is never guessed.
 */
export function sourcesOf(model: {
  bookReferences(): BookReference[];
  readonly livroId?: string;
}): SourceReference[] {
  const refs = model.bookReferences();
  if (refs.length > 0) return toSourceReferences(refs);
  const bookId = model.livroId;
  if (!bookId || bookId === UNDECLARED_BOOK) return [];
  const livro = Livro.find(bookId);
  if (!livro) return [];
  return [
    {
      bookId,
      bookName: livro.name,
      bookAbbreviation: livro.nomeCurto,
      formatted: livro.nomeCurto,
    },
  ];
}
