-- Full-text index over entries (FTS5, external content: the text lives only in `entries`).
-- unicode61 + remove_diacritics: "perche" finds "perché"; prefix indexes speed up "subn*".
-- Private entries have NULL title/body, so their content is never indexed.
CREATE VIRTUAL TABLE `entries_fts` USING fts5(
	title,
	body,
	content='entries',
	content_rowid='id',
	tokenize="unicode61 remove_diacritics 2",
	prefix='2 3'
);
--> statement-breakpoint
CREATE TRIGGER `entries_fts_after_insert` AFTER INSERT ON `entries` BEGIN
	INSERT INTO `entries_fts` (rowid, title, body) VALUES (new.id, new.title, new.body);
END;
--> statement-breakpoint
CREATE TRIGGER `entries_fts_after_delete` AFTER DELETE ON `entries` BEGIN
	INSERT INTO `entries_fts` (`entries_fts`, rowid, title, body) VALUES ('delete', old.id, old.title, old.body);
END;
--> statement-breakpoint
CREATE TRIGGER `entries_fts_after_update` AFTER UPDATE OF title, body ON `entries` BEGIN
	INSERT INTO `entries_fts` (`entries_fts`, rowid, title, body) VALUES ('delete', old.id, old.title, old.body);
	INSERT INTO `entries_fts` (rowid, title, body) VALUES (new.id, new.title, new.body);
END;
--> statement-breakpoint
-- Default categories (editable and deletable from the app).
INSERT INTO `categories` (`name`, `color`, `icon`, `sort_order`, `template`, `srs_enabled`, `created_at`, `updated_at`) VALUES
	('Cose imparate', '#2563eb', 'lightbulb', 0, '## Cosa ho imparato

## Perché conta

## Fonte
', 1, CAST(unixepoch('subsec') * 1000 AS INTEGER), CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	('Appunti', '#0d9488', 'notebook-pen', 1, '', 0, CAST(unixepoch('subsec') * 1000 AS INTEGER), CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	('Nozioni', '#7c3aed', 'graduation-cap', 2, '## Definizione

## Esempio
', 1, CAST(unixepoch('subsec') * 1000 AS INTEGER), CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	('Racconti', '#db2777', 'book-open', 3, '', 0, CAST(unixepoch('subsec') * 1000 AS INTEGER), CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	('Idee', '#d97706', 'sparkles', 4, '## L''idea

## Perché potrebbe funzionare

## Prossimo passo
', 0, CAST(unixepoch('subsec') * 1000 AS INTEGER), CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	('Citazioni', '#64748b', 'quote', 5, '>

— ', 0, CAST(unixepoch('subsec') * 1000 AS INTEGER), CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	('Note generali', '#16a34a', 'sticky-note', 6, '', 0, CAST(unixepoch('subsec') * 1000 AS INTEGER), CAST(unixepoch('subsec') * 1000 AS INTEGER));
