-- A recipe holds up to six example photos, in order; the first is its cover (AGENTS.md §3-1).
-- `photo_paths` is a JSON array of the paths `photo_path` held one of, written by the photo
-- endpoints only (worker/recipe-photos.ts).
alter table recipes add column photo_paths text not null default '[]'
  check (json_type(photo_paths) = 'array');
update recipes set photo_paths = json_array(photo_path) where photo_path is not null;
alter table recipes drop column photo_path;
