# Database

SQLite dengan mode WAL dan `foreign_keys = ON`. Waktu disimpan sebagai milidetik UTC.

```mermaid
erDiagram
  events ||--o{ ticket_types : punya
  events ||--o{ gates : punya
  events ||--o{ members : ditugaskan
  events ||--o{ vendors : memakai
  events ||--o{ tasks : punya
  events ||--o{ incidents : mencatat
  ticket_types ||--o{ tickets : menerbitkan
  gates ||--o{ scans : menerima
  gates ||--o{ queue_reports : dilaporkan
  tickets ||--o{ scans : dipindai
  users ||--o{ members : menjadi
  users ||--o{ sessions : masuk
  members ||--o{ tasks : mengerjakan
  vendors ||--o{ tasks : terkait
  tasks ||--o{ task_deps : bergantung
```

| Tabel | Kolom penting |
|---|---|
| `users` | `email` unik, `password_hash`, `role` (`admin`, `coordinator`, `gate`, `crew`), `active` |
| `sessions` | `token_hash`, `user_id`, `expires_at` |
| `events` | `slug` unik, `starts_at`, `ends_at`, `gates_open_at`, `utc_offset` (7, 8, 9), `show_rate`, `status` |
| `ticket_types` | `price`, `quota` |
| `gates` | `code`, `rate_per_staff` (orang per menit), `is_open`, `staff_changed_at` (kapan jumlah petugas terakhir berubah) |
| `tickets` | `code` unik, `payment` (`free`, `pending`, `paid`), `status` (`active`, `cancelled`), `gate_id` saran, `checked_in_at`, `checked_in_gate_id` |
| `scans` | `client_id` unik, `result`, `scanned_at` |
| `queue_reports` | `count`, `reported_at` |
| `members` | `division`, `position`, `gate_id`, `duty` (`off`, `on`, `break`, `done`) |
| `tasks` | `member_id`, `vendor_id`, `priority`, `status` (`todo`, `doing`, `blocked`, `done`), `due_at` |
| `task_deps` | `task_id`, `depends_on_id` |
| `vendors` | `category`, `fee`, `arrive_at`, `arrived_at`, `status` (`contacted`, `confirmed`, `arrived`, `done`, `cancelled`) |
| `incidents` | `key`, `severity`, `title`, `opened_at`, `last_seen_at`, `closed_at` |

Status acara: `draft` → `open` → `closed` → `finished`. Pendaftaran hanya berjalan saat `open`; check-in berjalan saat `open` atau `closed`.

`PRAGMA user_version` menyimpan versi skema.
