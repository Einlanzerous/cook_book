/**
 * Free-text recipe search (COOK-16), the `q` of GET /api/search and of the MCP
 * search_recipes tool.
 *
 * Postgres full-text over one document per recipe: title, cook, source, tags,
 * ingredient names, description. Every word must appear somewhere in that
 * document, in any order and any field, so "chicken thighs" finds "boneless
 * chicken thigh" and "Ada soup" finds Ada's soup. Words match by prefix, because
 * the box searches while the person is still typing. A plain case-insensitive
 * substring match is ORed in: it covers what stemming drops (a cook called
 * "Will" is an English stop word) and mid-word fragments.
 *
 * The document is built at query time, with no index: the library is tens of
 * recipes, and it spans four tables, so an index would need triggers.
 */

/** "Chicken thighs!" -> "chicken:* & thighs:*"; '' when there is no word in it. */
export function prefixTsQuery(term) {
  // Only letters, marks and digits survive, so no tsquery operator can.
  const words = term.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return words.map((w) => `${w}:*`).join(' & ');
}

/** Ids of the recipes matching `term`, best match first, then newest. */
export async function matchingRecipeIds(prisma, term) {
  const query = prefixTsQuery(term);
  const rows = await prisma.$queryRaw`
    WITH parts AS (
      SELECT r.id, r."updatedAt", r.title,
        COALESCE(r.description, '') AS description,
        COALESCE(c.name, '') AS cook,
        -- 'manual' is the stored marker for "no source", never shown to anyone.
        CASE WHEN lower(trim(r.source)) = 'manual' THEN '' ELSE r.source END AS source,
        COALESCE((SELECT string_agg(t.name, E'\n') FROM "_RecipeTags" rt JOIN "Tag" t ON t.id = rt."B" WHERE rt."A" = r.id), '') AS tags,
        COALESCE((SELECT string_agg(i.name, E'\n') FROM "Ingredient" i WHERE i."recipeId" = r.id), '') AS ingredients
      FROM "Recipe" r LEFT JOIN "Contributor" c ON c.id = r."contributorId"
    ), docs AS (
      SELECT id, "updatedAt",
        setweight(to_tsvector('english', title), 'A')
          || setweight(to_tsvector('english', concat_ws(E'\n', cook, source, tags)), 'B')
          || setweight(to_tsvector('english', ingredients), 'C')
          || setweight(to_tsvector('english', description), 'D') AS doc,
        lower(concat_ws(E'\n', title, cook, source, tags, ingredients, description)) AS plain
      FROM parts
    )
    SELECT id FROM docs
    WHERE doc @@ to_tsquery('english', ${query}) OR strpos(plain, lower(${term})) > 0
    ORDER BY ts_rank(doc, to_tsquery('english', ${query})) DESC, "updatedAt" DESC, id`;
  return rows.map((r) => r.id);
}
