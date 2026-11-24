CREATE TABLE `wiki_changes` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`page_id` text NOT NULL,
	`reason` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER wiki_page_created AFTER INSERT ON wiki_pages BEGIN
  INSERT INTO wiki_changes(page_id,reason,created_at) VALUES(NEW.id,'page_created',NEW.updated_at);
END;
--> statement-breakpoint
CREATE TRIGGER wiki_page_updated AFTER UPDATE ON wiki_pages BEGIN
  INSERT INTO wiki_changes(page_id,reason,created_at) VALUES(NEW.id,'page_updated',NEW.updated_at);
END;
--> statement-breakpoint
CREATE TRIGGER wiki_page_deleted AFTER DELETE ON wiki_pages BEGIN
  INSERT INTO wiki_changes(page_id,reason,created_at) VALUES(OLD.id,'page_deleted',strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
--> statement-breakpoint
CREATE TRIGGER wiki_source_updated AFTER UPDATE ON wiki_documents BEGIN
  INSERT INTO wiki_changes(page_id,reason,created_at)
  SELECT p.id,'source_updated',NEW.updated_at FROM wiki_pages p
  WHERE EXISTS(SELECT 1 FROM json_each(p.payload,'$.citations') c WHERE json_extract(c.value,'$.sourceId')=NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER wiki_source_deleted AFTER DELETE ON wiki_documents BEGIN
  INSERT INTO wiki_changes(page_id,reason,created_at)
  SELECT p.id,'source_deleted',strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM wiki_pages p
  WHERE EXISTS(SELECT 1 FROM json_each(p.payload,'$.citations') c WHERE json_extract(c.value,'$.sourceId')=OLD.id);
END;
