-- Starting calendars (renamable, recolourable and removable from the app).
INSERT INTO `calendars` (`name`, `color`, `sort_order`, `created_at`, `updated_at`) VALUES
	('Scuola', '#2563eb', 0, CAST(unixepoch('subsec') * 1000 AS INTEGER), CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	('Lavoro', '#d97706', 1, CAST(unixepoch('subsec') * 1000 AS INTEGER), CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	('Personale', '#16a34a', 2, CAST(unixepoch('subsec') * 1000 AS INTEGER), CAST(unixepoch('subsec') * 1000 AS INTEGER)),
	('Homelab', '#7c3aed', 3, CAST(unixepoch('subsec') * 1000 AS INTEGER), CAST(unixepoch('subsec') * 1000 AS INTEGER));
