# Every CrateDB table, for the pipelines and for the webapp. f/sync/init/cratedb creates the tables that are missing
# and adds the columns that are missing; it never changes or drops a column.
#
# Per table:
#   columns      name -> type and constraints, as in CREATE TABLE
#   primary_key  column names
#   shards       number of shards
#   clustered_by optional routing column
#   timestamps   False for a table that lists its own created_at/updated_at, or has none. Otherwise both are added
#                as TIMESTAMP.
#   replicas     optional number_of_replicas for a new table, such as "0-1". Without it, the cluster default.
#   rows         optional rows the table must hold, inserted on every run unless their key already exists.
# Archive objects must have stable nested mappings before the first bulk ON CONFLICT update.
ARCHIVE_COLUMN_TYPES = {key: "TEXT" for key in (
    "provider", "dataset", "revision", "provider_url", "file_sha256", "record_sha256", "article_sha256", "payload_kind",
)} | {key: "BIGINT" for key in ("retrieved_at", "byte_offset", "byte_length")}
ARCHIVE_OBJECT_SQL = "OBJECT(DYNAMIC) AS (" + ", ".join(f"{key} {kind}" for key, kind in ARCHIVE_COLUMN_TYPES.items()) + ")"

SCHEMAS = {
    "award_publication": {
        "columns": {"name": "TEXT", "generation": "TEXT", "published_at": "TIMESTAMP"},
        "primary_key": ["name"], "shards": 1, "timestamps": False,
    },
    "award_title_result": {
        "columns": {
            "award_name": "TEXT",
            "category_key": "TEXT",
            "category_name": "TEXT",
            "ceremony_key": "TEXT",
            "ceremony_label": "TEXT",
            "ceremony_year": "TEXT",
            "coverage_status": "TEXT",
            "generation": "TEXT",
            "has_nomination": "BOOLEAN",
            "has_win": "BOOLEAN",
            "media_tmdb_id": "INTEGER",
            "media_type": "TEXT",
            "program_key": "TEXT",
            "reference_urls": "ARRAY(TEXT)",
            "result_id": "TEXT",
            "source_names": "ARRAY(TEXT)",
            "source_row_count": "INTEGER",
            "totals_available": "BOOLEAN",
        },
        "primary_key": ["media_tmdb_id", "media_type", "generation", "result_id"],
        "shards": 3, "timestamps": False,
    },
    "award_person_result": {
        "columns": {
            "award_name": "TEXT",
            "category_key": "TEXT",
            "category_name": "TEXT",
            "ceremony_key": "TEXT",
            "ceremony_label": "TEXT",
            "ceremony_year": "TEXT",
            "coverage_status": "TEXT",
            "entry_id": "TEXT",
            "generation": "TEXT",
            "has_nomination": "BOOLEAN",
            "has_win": "BOOLEAN",
            "person_tmdb_id": "INTEGER",
            "program_key": "TEXT",
            "reference_urls": "ARRAY(TEXT)",
            "result_id": "TEXT",
            "source_names": "ARRAY(TEXT)",
            "source_row_count": "INTEGER",
            "totals_available": "BOOLEAN",
            "works_json": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
            "portrayals_json": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
        },
        "primary_key": ["generation", "result_id"],
        "shards": 3, "timestamps": False,
    },
    # TVDB owns these enrichment snapshots; TMDB cast replacement never clears them.
    "tvdb_character": {
        "columns": {
            "media_type": "TEXT", "media_tmdb_id": "INTEGER", "tvdb_character_id": "BIGINT",
            "tvdb_title_id": "BIGINT", "tvdb_person_id": "BIGINT", "person_tmdb_id": "INTEGER",
            "credit_id": "TEXT", "character_name": "TEXT", "person_name": "TEXT",
            "image_url": "TEXT", "actor_image_url": "TEXT", "source_url": "TEXT",
            "source_fetched_at": "TIMESTAMP", "revision": "TIMESTAMP",
        },
        "primary_key": ["media_type", "media_tmdb_id", "tvdb_character_id"],
        "shards": 6, "timestamps": False,
    },
    "tvdb_nomination": {
        "columns": {
            "category_id": "BIGINT", "nominee_id": "BIGINT", "award_id": "BIGINT",
            "award_name": "TEXT", "category_name": "TEXT", "ceremony_year": "TEXT", "is_winner": "BOOLEAN",
            "media_type": "TEXT", "media_tmdb_id": "INTEGER", "tvdb_title_id": "BIGINT",
            "tvdb_episode_id": "BIGINT", "tvdb_character_id": "BIGINT", "recipient_name": "TEXT",
            "tvdb_person_id": "BIGINT", "person_tmdb_id": "INTEGER", "credit_id": "TEXT",
            "title_link_status": "TEXT", "actor_link_status": "TEXT", "character_link_status": "TEXT",
            "ceremony_year_valid": "BOOLEAN", "display_eligible": "BOOLEAN", "quality_flags": "ARRAY(TEXT)",
            "details": "TEXT", "dedupe_key": "TEXT", "raw_json": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
            "source_fetched_at": "TIMESTAMP", "revision": "TIMESTAMP",
        },
        "primary_key": ["category_id", "nominee_id"], "shards": 3, "timestamps": False,
    },
    "crawl_priority": {
        "columns": {
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "tmdb_id": "INTEGER",
            "demand": "BIGINT DEFAULT 0",
            "acknowledged_demand": "BIGINT DEFAULT 0",
            "claimed_demand": "BIGINT DEFAULT 0",
            "alias_demand_transfers": "OBJECT(DYNAMIC)",
            "last_success_at": "TIMESTAMP",
            # Accepted first-party title views; independent of metadata acknowledgment.
            "last_opened_at": "TIMESTAMP WITH TIME ZONE",
            "lease_token": "TEXT",
            "lease_expires_at": "TIMESTAMP",
        },
        "primary_key": ["media_type", "tmdb_id"],
        "shards": 3,
    },
    # ============================
    # ===== Anime Import Reference =====
    # ============================
    # Small, atomically published server-side reference dataset. Anime-Lists + Fribb.
    "anime_mapping_snapshot": {
        "columns": {
            "id": "TEXT",
            "payload": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
            "version": "TEXT",
            "refreshed_at": "TIMESTAMP",
        },
        "primary_key": ["id"],
        "shards": 1,
        "timestamps": False,
    },
    # ============================
    # ===== Core Lookups =====
    # ============================
    "age_certification": {
        "columns": {
            "certification_code": "TEXT",
            "country_code": "TEXT",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "meaning": "TEXT",
            "order_default": "INTEGER",
        },
        "primary_key": ["certification_code", "country_code", "media_type"],
        "shards": 2,
    },
    "country": {
        "columns": {
            "country_code": "TEXT",
            "english_name": "TEXT",
        },
        "primary_key": ["country_code"],
        "shards": 2,
    },
    "job": {
        "columns": {
            "job_title": "TEXT INDEX USING FULLTEXT",
            "department_name": "TEXT INDEX USING FULLTEXT",
        },
        "primary_key": ["job_title", "department_name"],
        "shards": 2,
    },
    "language": {
        "columns": {
            "language_code": "TEXT",
            "english_name": "TEXT",
            "native_name": "TEXT",
        },
        "primary_key": ["language_code"],
        "shards": 2,
    },
    "timezone": {
        "columns": {
            "country_code": "TEXT",
            "zones": "ARRAY(TEXT)",
        },
        "primary_key": ["country_code"],
        "shards": 2,
    },
    "genre": {
        "columns": {
            "tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "name": "TEXT INDEX USING FULLTEXT",
        },
        "primary_key": ["tmdb_id", "media_type"],
        "shards": 2,
    },
    "streaming_service": {
        "columns": {
            "tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "name": "TEXT INDEX USING FULLTEXT",
            "logo_path": "TEXT",
            "order_default": "INTEGER",
            "order_by_country": "OBJECT(DYNAMIC)",
        },
        "primary_key": ["tmdb_id", "media_type"],
        "shards": 2,
    },
    # ============================
    # ===== Movies and Shows =====
    # ============================
    "movie": {
        "columns": {
            "letterboxd_url": "TEXT",
            "letterboxd_id": "TEXT",
            "letterboxd_user_score_original": "DOUBLE",
            "letterboxd_user_score_normalized_percent": "DOUBLE",
            "letterboxd_user_score_rating_count": "BIGINT",
            "letterboxd_ratings_created_at": "TIMESTAMP",
            "letterboxd_ratings_updated_at": "TIMESTAMP",
            "tmdb_id": "INTEGER",
            "title": "TEXT INDEX USING FULLTEXT",
            "original_title": "TEXT INDEX USING FULLTEXT",
            "tagline": "TEXT INDEX USING FULLTEXT",
            "synopsis": "TEXT INDEX USING FULLTEXT",
            "popularity": "DOUBLE",
            "status": "TEXT",
            "adult": "BOOLEAN",
            "poster_path": "TEXT",
            "backdrop_path": "TEXT",
            "release_year": "INTEGER",
            "release_date": "TIMESTAMP",
            "movie_series_id": "INTEGER",
            "runtime": "INTEGER",
            "budget": "BIGINT",
            "revenue": "BIGINT",
            "age_certifications": "ARRAY(TEXT)",
            "genres": "ARRAY(TEXT)",
            "keywords": "ARRAY(TEXT)",
            "tropes": "ARRAY(TEXT)",
            "homepage": "TEXT",
            "imdb_id": "TEXT",
            "wikidata_id": "TEXT",
            "facebook_id": "TEXT",
            "instagram_id": "TEXT",
            "twitter_id": "TEXT",
            "production_company_ids": "ARRAY(INTEGER)",
            "production_country_codes": "ARRAY(TEXT)",
            "origin_country_codes": "ARRAY(TEXT)",
            "original_language_code": "TEXT",
            "spoken_language_codes": "ARRAY(TEXT)",
            "is_anime": "BOOLEAN",
            "production_method": "TEXT",
            "animation_style": "TEXT",
            "tmdb_url": "TEXT",
            "tmdb_user_score_original": "DOUBLE",
            "tmdb_user_score_normalized_percent": "DOUBLE",
            "tmdb_user_score_rating_count": "INTEGER",
            "imdb_url": "TEXT",
            "imdb_user_score_original": "DOUBLE",
            "imdb_user_score_normalized_percent": "DOUBLE",
            "imdb_user_score_rating_count": "INTEGER",
            "metacritic_url": "TEXT",
            "metacritic_user_score_original": "DOUBLE",
            "metacritic_user_score_normalized_percent": "DOUBLE",
            "metacritic_user_score_rating_count": "INTEGER",
            "metacritic_meta_score_original": "DOUBLE",
            "metacritic_meta_score_normalized_percent": "DOUBLE",
            "metacritic_meta_score_review_count": "INTEGER",
            "rotten_tomatoes_url": "TEXT",
            "rotten_tomatoes_audience_score_original": "DOUBLE",
            "rotten_tomatoes_audience_score_normalized_percent": "DOUBLE",
            "rotten_tomatoes_audience_score_rating_count": "INTEGER",
            "rotten_tomatoes_tomato_score_original": "DOUBLE",
            "rotten_tomatoes_tomato_score_normalized_percent": "DOUBLE",
            "rotten_tomatoes_tomato_score_review_count": "INTEGER",
            "goodwatch_user_score_normalized_percent": "DOUBLE",
            "goodwatch_user_score_rating_count": "INTEGER",
            "goodwatch_official_score_normalized_percent": "DOUBLE",
            "goodwatch_official_score_review_count": "INTEGER",
            "goodwatch_overall_score_normalized_percent": "DOUBLE",
            "goodwatch_overall_score_voting_count": "INTEGER",
            "streaming_country_codes": "ARRAY(TEXT)",
            "streaming_service_ids": "ARRAY(INTEGER)",
            "streaming_availabilities": "ARRAY(TEXT)",
            "tmdb_recommendation_ids": "ARRAY(INTEGER)",
            "tmdb_similar_ids": "ARRAY(INTEGER)",
            "essence_text": "TEXT INDEX USING FULLTEXT",
            "essence_tags": "ARRAY(TEXT)",
            "fingerprint_scores": "OBJECT(DYNAMIC)",
            "fingerprint_highlight_keys": "ARRAY(TEXT)",
            "content_advisories": "ARRAY(TEXT)",
            "suitability_solo_watch": "BOOLEAN",
            "suitability_date_night": "BOOLEAN",
            "suitability_group_party": "BOOLEAN",
            "suitability_family": "BOOLEAN",
            "suitability_partner": "BOOLEAN",
            "suitability_friends": "BOOLEAN",
            "suitability_kids": "BOOLEAN",
            "suitability_teens": "BOOLEAN",
            "suitability_adults": "BOOLEAN",
            "suitability_intergenerational": "BOOLEAN",
            "suitability_public_viewing_safe": "BOOLEAN",
            "context_is_thought_provoking": "BOOLEAN",
            "context_is_pure_escapism": "BOOLEAN",
            "context_is_background_friendly": "BOOLEAN",
            "context_is_comfort_watch": "BOOLEAN",
            "context_is_binge_friendly": "BOOLEAN",
            "context_is_drop_in_friendly": "BOOLEAN",
            "tmdb_details_created_at": "TIMESTAMP",
            "tmdb_details_updated_at": "TIMESTAMP",
            "tmdb_providers_created_at": "TIMESTAMP",
            "tmdb_providers_updated_at": "TIMESTAMP",
            "imdb_ratings_created_at": "TIMESTAMP",
            "imdb_ratings_updated_at": "TIMESTAMP",
            "metacritic_ratings_created_at": "TIMESTAMP",
            "metacritic_ratings_updated_at": "TIMESTAMP",
            "rotten_tomatoes_ratings_created_at": "TIMESTAMP",
            "rotten_tomatoes_ratings_updated_at": "TIMESTAMP",
            "tvtropes_tags_created_at": "TIMESTAMP",
            "tvtropes_tags_updated_at": "TIMESTAMP",
            "dna_created_at": "TIMESTAMP",
            "dna_updated_at": "TIMESTAMP",
        },
        "primary_key": ["tmdb_id"],
        "shards": 12,
    },
    "show": {
        "columns": {
            "tmdb_id": "INTEGER",
            "tvdb_id": "INTEGER",
            "title": "TEXT INDEX USING FULLTEXT",
            "original_title": "TEXT INDEX USING FULLTEXT",
            "tagline": "TEXT INDEX USING FULLTEXT",
            "synopsis": "TEXT INDEX USING FULLTEXT",
            "popularity": "DOUBLE",
            "status": "TEXT",
            "adult": "BOOLEAN",
            "poster_path": "TEXT",
            "backdrop_path": "TEXT",
            "release_year": "INTEGER",
            "first_air_date": "TIMESTAMP",
            "last_air_date": "TIMESTAMP",
            "number_of_seasons": "INTEGER",
            "number_of_episodes": "INTEGER",
            "episode_runtime": "ARRAY(INTEGER)",
            "in_production": "BOOLEAN",
            "budget": "BIGINT",
            "revenue": "BIGINT",
            "age_certifications": "ARRAY(TEXT)",
            "genres": "ARRAY(TEXT)",
            "keywords": "ARRAY(TEXT)",
            "tropes": "ARRAY(TEXT)",
            "homepage": "TEXT",
            "imdb_id": "TEXT",
            "wikidata_id": "TEXT",
            "facebook_id": "TEXT",
            "instagram_id": "TEXT",
            "twitter_id": "TEXT",
            "production_company_ids": "ARRAY(INTEGER)",
            "network_ids": "ARRAY(INTEGER)",
            "production_country_codes": "ARRAY(TEXT)",
            "origin_country_codes": "ARRAY(TEXT)",
            "original_language_code": "TEXT",
            "spoken_language_codes": "ARRAY(TEXT)",
            "is_anime": "BOOLEAN",
            "production_method": "TEXT",
            "animation_style": "TEXT",
            "tmdb_url": "TEXT",
            "tmdb_user_score_original": "DOUBLE",
            "tmdb_user_score_normalized_percent": "DOUBLE",
            "tmdb_user_score_rating_count": "INTEGER",
            "imdb_url": "TEXT",
            "imdb_user_score_original": "DOUBLE",
            "imdb_user_score_normalized_percent": "DOUBLE",
            "imdb_user_score_rating_count": "INTEGER",
            "metacritic_url": "TEXT",
            "metacritic_user_score_original": "DOUBLE",
            "metacritic_user_score_normalized_percent": "DOUBLE",
            "metacritic_user_score_rating_count": "INTEGER",
            "metacritic_meta_score_original": "DOUBLE",
            "metacritic_meta_score_normalized_percent": "DOUBLE",
            "metacritic_meta_score_review_count": "INTEGER",
            "rotten_tomatoes_url": "TEXT",
            "rotten_tomatoes_audience_score_original": "DOUBLE",
            "rotten_tomatoes_audience_score_normalized_percent": "DOUBLE",
            "rotten_tomatoes_audience_score_rating_count": "INTEGER",
            "rotten_tomatoes_tomato_score_original": "DOUBLE",
            "rotten_tomatoes_tomato_score_normalized_percent": "DOUBLE",
            "rotten_tomatoes_tomato_score_review_count": "INTEGER",
            "goodwatch_user_score_normalized_percent": "DOUBLE",
            "goodwatch_user_score_rating_count": "INTEGER",
            "goodwatch_official_score_normalized_percent": "DOUBLE",
            "goodwatch_official_score_review_count": "INTEGER",
            "goodwatch_overall_score_normalized_percent": "DOUBLE",
            "goodwatch_overall_score_voting_count": "INTEGER",
            "streaming_country_codes": "ARRAY(TEXT)",
            "streaming_service_ids": "ARRAY(INTEGER)",
            "streaming_availabilities": "ARRAY(TEXT)",
            "tmdb_recommendation_ids": "ARRAY(INTEGER)",
            "tmdb_similar_ids": "ARRAY(INTEGER)",
            "essence_text": "TEXT INDEX USING FULLTEXT",
            "essence_tags": "ARRAY(TEXT)",
            "fingerprint_scores": "OBJECT(DYNAMIC)",
            "fingerprint_highlight_keys": "ARRAY(TEXT)",
            "content_advisories": "ARRAY(TEXT)",
            "suitability_solo_watch": "BOOLEAN",
            "suitability_date_night": "BOOLEAN",
            "suitability_group_party": "BOOLEAN",
            "suitability_family": "BOOLEAN",
            "suitability_partner": "BOOLEAN",
            "suitability_friends": "BOOLEAN",
            "suitability_kids": "BOOLEAN",
            "suitability_teens": "BOOLEAN",
            "suitability_adults": "BOOLEAN",
            "suitability_intergenerational": "BOOLEAN",
            "suitability_public_viewing_safe": "BOOLEAN",
            "context_is_thought_provoking": "BOOLEAN",
            "context_is_pure_escapism": "BOOLEAN",
            "context_is_background_friendly": "BOOLEAN",
            "context_is_comfort_watch": "BOOLEAN",
            "context_is_binge_friendly": "BOOLEAN",
            "context_is_drop_in_friendly": "BOOLEAN",
            "tmdb_details_created_at": "TIMESTAMP",
            "tmdb_details_updated_at": "TIMESTAMP",
            "tmdb_providers_created_at": "TIMESTAMP",
            "tmdb_providers_updated_at": "TIMESTAMP",
            "imdb_ratings_created_at": "TIMESTAMP",
            "imdb_ratings_updated_at": "TIMESTAMP",
            "metacritic_ratings_created_at": "TIMESTAMP",
            "metacritic_ratings_updated_at": "TIMESTAMP",
            "rotten_tomatoes_ratings_created_at": "TIMESTAMP",
            "rotten_tomatoes_ratings_updated_at": "TIMESTAMP",
            "tvtropes_tags_created_at": "TIMESTAMP",
            "tvtropes_tags_updated_at": "TIMESTAMP",
            "dna_created_at": "TIMESTAMP",
            "dna_updated_at": "TIMESTAMP",
            # Last time the show's episodes were fetched from TMDB and copied to `episode`.
            # Set for a show without episodes too; NULL means not crawled yet.
            "episodes_updated_at": "TIMESTAMP",
            # How many regular episodes have aired: season_number > 0, not removed, air_date today
            # (UTC) or earlier. Written by f/sync/copy/tmdb_episodes whenever it copies the show, so
            # it is up to a day behind the calendar. NULL means not crawled yet. Member tracking
            # compares it with a member's watched episodes to find Seen shows with new episodes.
            "aired_episode_count": "INTEGER",
        },
        "primary_key": ["tmdb_id"],
        "shards": 12,
    },
    "movie_series": {
        "columns": {
            "tmdb_id": "INTEGER",
            "name": "TEXT INDEX USING FULLTEXT",
            "poster_path": "TEXT",
            "backdrop_path": "TEXT",
        },
        "primary_key": ["tmdb_id"],
        "shards": 3,
    },
    "season": {
        "columns": {
            "tmdb_id": "INTEGER",
            "show_id": "INTEGER",
            "name": "TEXT INDEX USING FULLTEXT",
            "season_number": "INTEGER",
            "air_date": "TIMESTAMP",
            "episode_count": "INTEGER",
            "overview": "TEXT INDEX USING FULLTEXT",
            "poster_path": "TEXT",
            "vote_average": "DOUBLE",
        },
        "primary_key": ["tmdb_id"],
        "shards": 12,
    },
    # The episodes of every show in TMDB's numbering (Episode list), one row per TMDB episode
    # (f/sync/copy/tmdb_episodes, docs/episode-catalog.md). Season 0 holds the specials. One
    # show's list is one routed read. The key is the episode id, not season and number, because
    # a watch stores the id: a renumbered episode stays the same row.
    "episode": {
        "columns": {
            "show_id": "INTEGER",
            "tmdb_id": "INTEGER",  # TMDB episode id
            "season_tmdb_id": "INTEGER",  # season.tmdb_id
            "season_number": "INTEGER",  # 0 = special
            "episode_number": "INTEGER",
            "name": "TEXT",
            "air_date": "TIMESTAMP",  # midnight UTC of TMDB's date, NULL when unknown
            # When the episode comes out, from Trakt (f/sync/release_times), kept only within a day or so of
            # air_date. NULL means "from midnight UTC of air_date". The TMDB copy never writes it.
            "release_at": "TIMESTAMP",
            "runtime": "INTEGER",
            "still_path": "TEXT",
            "episode_type": "TEXT",  # standard, mid_season, finale
            # TMDB's description, shown when an episode is opened and never searched or filtered.
            # No index and no column store: each refuses a value above 32,766 bytes.
            "overview": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
            "tmdb_user_score_original": "DOUBLE",
            "tmdb_user_score_rating_count": "INTEGER",
            # NULL until an import or backfill resolves them; the copy never writes them.
            "imdb_id": "TEXT",
            "tvdb_id": "INTEGER",
            # Set when TMDB no longer lists the episode. The row is deleted 180 days later.
            "removed_at": "TIMESTAMP",
        },
        "primary_key": ["show_id", "tmdb_id"],
        "clustered_by": "show_id",
        "shards": 6,
    },
    # Additive TMDB text translations, isolated from canonical episode membership.
    "season_translation": {
        "columns": {
            "show_id": "INTEGER",
            "tmdb_id": "INTEGER",
            "language_code": "TEXT",
            "country_code": "TEXT",
            "name": "TEXT INDEX OFF",
            "overview": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
        },
        "primary_key": ["show_id", "tmdb_id", "language_code", "country_code"],
        "clustered_by": "show_id",
        "shards": 6,
        "replicas": "0-1",
        "timestamps": False,
    },
    "episode_translation": {
        "columns": {
            "show_id": "INTEGER",
            "tmdb_id": "INTEGER",
            "language_code": "TEXT",
            "country_code": "TEXT",
            "name": "TEXT INDEX OFF",
            "overview": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
        },
        "primary_key": ["show_id", "tmdb_id", "language_code", "country_code"],
        "clustered_by": "show_id",
        "shards": 6,
        "replicas": "0-1",
        "timestamps": False,
    },
    # IMDb episode ratings in IMDb's numbering (f/imdb_datasets/ingest), one row per TMDB show
    # and IMDb episode. A special has a NULL season_number. One show's grid is one routed read.
    "imdb_episode": {
        "columns": {
            "show_id": "INTEGER",
            "imdb_episode_id": "TEXT",
            "imdb_show_id": "TEXT",
            "season_number": "INTEGER",
            "episode_number": "INTEGER",
            "name": "TEXT",
            "imdb_user_score_original": "DOUBLE",
            "imdb_user_score_rating_count": "INTEGER",
        },
        "primary_key": ["show_id", "imdb_episode_id"],
        "clustered_by": "show_id",
        "shards": 6,
    },
    # IMDb season scores in IMDb's numbering: the vote-weighted mean of the season's rated
    # episodes, without specials. Seasons without a rated episode have no row.
    "imdb_season": {
        "columns": {
            "show_id": "INTEGER",
            "season_number": "INTEGER",
            "imdb_show_id": "TEXT",
            "imdb_user_score_original": "DOUBLE",
            "imdb_user_score_rating_count": "BIGINT",
            "imdb_rated_episode_count": "INTEGER",
            "max_episode_number": "INTEGER",
        },
        "primary_key": ["show_id", "season_number"],
        "clustered_by": "show_id",
        "shards": 6,
    },
    # Rotten Tomatoes and Metacritic season scores (f/critic_sites/crawl, #152), one row per
    # TMDB show and season in the site's numbering. A season the site lists without a critic
    # score has a row with NULL scores. Column names follow the show table's.
    "rotten_tomatoes_season": {
        "columns": {
            "show_id": "INTEGER",
            "season_number": "INTEGER",
            "rotten_tomatoes_url": "TEXT",
            "rotten_tomatoes_tomato_score_original": "DOUBLE",
            "rotten_tomatoes_tomato_score_review_count": "INTEGER",
            "rotten_tomatoes_audience_score_original": "DOUBLE",
            "rotten_tomatoes_audience_score_rating_count": "INTEGER",
        },
        "primary_key": ["show_id", "season_number"],
        "clustered_by": "show_id",
        "shards": 6,
    },
    "metacritic_season": {
        "columns": {
            "show_id": "INTEGER",
            "season_number": "INTEGER",
            "metacritic_url": "TEXT",
            "metacritic_meta_score_original": "DOUBLE",
            "metacritic_meta_score_review_count": "INTEGER",
            "metacritic_user_score_original": "DOUBLE",
            "metacritic_user_score_rating_count": "INTEGER",
        },
        "primary_key": ["show_id", "season_number"],
        "clustered_by": "show_id",
        "shards": 6,
    },
    # ============================
    # ===== Related Metadata =====
    # ============================
    "media_image": {
        "columns": {
            "media_tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "image_type": "TEXT",
            "url_path": "TEXT",
            "language_code": "TEXT",
            "aspect_ratio": "DOUBLE",
            "width": "INTEGER",
            "height": "INTEGER",
            "tmdb_vote_average": "DOUBLE",
            "tmdb_vote_count": "INTEGER",
        },
        "primary_key": [
            "media_tmdb_id",
            "media_type",
            "image_type",
            "url_path",
            "language_code",
        ],
        "shards": 12,
    },
    "media_video": {
        "columns": {
            "media_tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "tmdb_id": "TEXT",
            "video_type": "TEXT",
            "site": "TEXT",
            "site_key": "TEXT",
            "language_code": "TEXT",
            "country_code": "TEXT",
            "name": "TEXT",
            "size": "INTEGER",
            "official": "BOOLEAN",
            "published_at": "TIMESTAMP",
        },
        "primary_key": ["media_tmdb_id", "media_type", "tmdb_id"],
        "shards": 12,
    },
    "profile_tropes_snapshot": {
        "columns": {
            "owner_id": "TEXT",
            "read_from": "LONG",
            "pool": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
        },
        "primary_key": ["owner_id"],
        "shards": 3,
        "timestamps": False,
    },
    "trope_catalog_page": {
        "object_columns": {"source_archive": ARCHIVE_COLUMN_TYPES},
        "columns": {
            "url": "TEXT", "title": "TEXT",
            "description": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
            "description_doc": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
            "description_hash": "TEXT", "source": "TEXT", "source_hash": "TEXT",
            "fetched_at": "TIMESTAMP", "source_archive": ARCHIVE_OBJECT_SQL,
            "imported_at": "TIMESTAMP", "updated_at": "TIMESTAMP",
        },
        "primary_key": ["url"], "shards": 3, "timestamps": False,
    },
    "trope_catalog_reference": {
        "object_columns": {"source_archive": ARCHIVE_COLUMN_TYPES},
        "columns": {
            "reference_url": "TEXT", "canonical_url": "TEXT",
            "source_hash": "TEXT", "fetched_at": "TIMESTAMP", "source_archive": ARCHIVE_OBJECT_SQL,
            "imported_at": "TIMESTAMP", "updated_at": "TIMESTAMP",
        },
        "primary_key": ["reference_url"], "shards": 3, "timestamps": False,
    },
    "trope_catalog": {
        "object_columns": {"source_archive": ARCHIVE_COLUMN_TYPES},
        "columns": {
            "name": "TEXT",
            "url": "TEXT",
            "description": "TEXT INDEX OFF",
            "description_doc": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
            "description_hash": "TEXT",
            "source": "TEXT",
            "source_hash": "TEXT",
            "fetched_at": "TIMESTAMP",
            "source_archive": ARCHIVE_OBJECT_SQL,
            "imported_at": "TIMESTAMP",
            "updated_at": "TIMESTAMP",
        },
        "primary_key": ["name"],
        "shards": 3,
        "timestamps": False,
    },
    "trope": {
        "columns": {
            "media_tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "name": "TEXT INDEX USING FULLTEXT",
            "url": "TEXT",
            "content": "TEXT INDEX USING FULLTEXT",
            "content_length": "INTEGER",
        },
        "primary_key": ["media_tmdb_id", "media_type", "name"],
        "shards": 3,
    },
    "alternative_title": {
        "columns": {
            "media_tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "country_code": "TEXT",
            "title": "TEXT INDEX USING FULLTEXT",
        },
        "primary_key": ["media_tmdb_id", "media_type", "country_code"],
        "shards": 6,
    },
    "translation": {
        "columns": {
            "media_tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "language_code": "TEXT",
            "country_code": "TEXT",
            "name": "TEXT",
            "english_name": "TEXT",
            "title": "TEXT INDEX USING FULLTEXT",
            "overview": "TEXT INDEX USING FULLTEXT",
            "tagline": "TEXT",
            "homepage": "TEXT",
            "runtime": "INTEGER",
        },
        "primary_key": ["media_tmdb_id", "media_type", "language_code", "country_code"],
        "shards": 6,
    },
    "release_event": {
        "columns": {
            "media_tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "country_code": "TEXT",
            "release_type": "INTEGER",
            "release_date": "TIMESTAMP",
            "certification": "TEXT",
            "note": "TEXT",
            "descriptors": "ARRAY(TEXT)",
        },
        "primary_key": [
            "media_tmdb_id",
            "media_type",
            "country_code",
            "release_date",
            "release_type",
            "certification",
        ],
        "shards": 6,
    },
    "production_company": {
        "columns": {
            "tmdb_id": "INTEGER",
            "name": "TEXT INDEX USING FULLTEXT",
            "logo_path": "TEXT",
            "origin_country": "TEXT",
        },
        "primary_key": ["tmdb_id"],
        "shards": 2,
    },
    "network": {
        "columns": {
            "tmdb_id": "INTEGER",
            "name": "TEXT INDEX USING FULLTEXT",
            "logo_path": "TEXT",
            "origin_country": "TEXT",
        },
        "primary_key": ["tmdb_id"],
        "shards": 2,
    },
    "person": {
        "columns": {
            "tmdb_id": "INTEGER",
            "name": "TEXT INDEX USING FULLTEXT",
            "original_name": "TEXT",
            "profile_path": "TEXT",
            "tvdb_id": "BIGINT",
            "tvdb_profile_url": "TEXT",
            "tvdb_profile_updated_at": "TIMESTAMP",
            "popularity": "DOUBLE",
            "adult": "BOOLEAN",
            "gender": "INTEGER",
            "known_for_department": "TEXT",
        },
        "primary_key": ["tmdb_id"],
        "shards": 6,
    },
    "person_appeared_in": {
        "columns": {
            "media_tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "person_tmdb_id": "INTEGER",
            "credit_id": "TEXT",
            "character": "TEXT",
            "order_default": "INTEGER",
            "episode_count_character": "INTEGER",
            "episode_count_total": "INTEGER",
        },
        "primary_key": ["media_tmdb_id", "media_type", "person_tmdb_id", "credit_id"],
        "shards": 6,
    },
    "person_worked_on": {
        "columns": {
            "media_tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "person_tmdb_id": "INTEGER",
            "credit_id": "TEXT",
            "job": "TEXT",
            "department": "TEXT",
            "episode_count_job": "INTEGER",
            "episode_count_total": "INTEGER",
        },
        "primary_key": ["media_tmdb_id", "media_type", "person_tmdb_id", "credit_id"],
        "shards": 6,
    },
    "streaming_evidence": {
        "columns": {"media_tmdb_id": "INTEGER", "media_type": "TEXT", "country_code": "TEXT", "payload": "TEXT INDEX OFF STORAGE WITH (columnstore = false)"},
        "primary_key": ["media_tmdb_id", "media_type", "country_code"],
        "shards": 6,
    },
    "availability_history": {
        "columns": {
            "media_tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "country_code": "TEXT",
            "streaming_service_id": "INTEGER",
            "streaming_type": "TEXT CHECK (streaming_type IN ('flatrate','free','ads'))",
            # UTC midnight milliseconds: Crate has timestamp types, not a DATE type.
            "observed_at": "TIMESTAMP WITH TIME ZONE",
            "appeared_on": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "appeared_after": "TIMESTAMP WITH TIME ZONE",
            "appeared_source": "TEXT NOT NULL CHECK (appeared_source IN ('title','premiere','backfill'))",
            "appeared_precision": "TEXT NOT NULL CHECK (appeared_precision IN ('exact','unknown'))",
            "last_seen_on": "TIMESTAMP WITH TIME ZONE",
            "dropped_on": "TIMESTAMP WITH TIME ZONE",
            # Precision is authoritative: appeared_after can be yesterday even
            # when today's cached read leaves appeared_precision unknown.
            "dropped_precision": "TEXT CHECK (dropped_precision IN ('exact','unknown'))",
        },
        # A day alone cannot distinguish two stays that start on the same day.
        "primary_key": ["media_tmdb_id", "media_type", "country_code", "streaming_service_id", "streaming_type", "observed_at"],
        "clustered_by": "media_tmdb_id",
        "checks": ["(dropped_on IS NULL) = (dropped_precision IS NULL)"],
        "shards": 12,
    },
    "streaming_availability": {
        "columns": {
            "media_tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "country_code": "TEXT",
            "streaming_type": "TEXT",
            "streaming_service_id": "INTEGER",
            "display_priority": "INTEGER",
            "tmdb_link": "TEXT",
            "stream_url": "TEXT",
            "price_dollar": "DOUBLE",
            "quality": "TEXT",
        },
        "primary_key": [
            "media_tmdb_id",
            "media_type",
            "country_code",
            "streaming_service_id",
            "streaming_type",
        ],
        "shards": 12,
    },
    # Where another source than the offers says a title streams (docs/streaming-hints.md). A hint is never an offer:
    # filters, Newly available and notifications read streaming_availability and must not read this table.
    "streaming_hint": {
        "columns": {
            "media_tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "source": "TEXT",
            # One service, under every id our catalog has for it.
            "streaming_service_ids": "ARRAY(INTEGER)",
            # How the service offers the network's other shows: flatrate, free or ads.
            "streaming_type": "TEXT",
            "country_codes": "ARRAY(TEXT)",
            # The premiere: the later of the source's day and ours.
            "premiered_at": "TIMESTAMP",
            "source_url": "TEXT",
        },
        "primary_key": ["media_tmdb_id", "media_type", "source"],
        "shards": 1,
    },
    # ============================
    # ===== User Data ============
    # ============================
    # init/cratedb adds created_at and updated_at to every table; the user tables declare them
    # because the webapp reads them (the Wishlist sorts by created_at, the time a title was added).
    "user_setting": {
        "columns": {
            "user_id": "TEXT",
            "key": "TEXT",
            "value": "TEXT",
            "created_at": "TIMESTAMP",
            "updated_at": "TIMESTAMP",
        },
        "primary_key": ["user_id", "key"],
        "shards": 3,
    },
    "user_skipped": {
        "columns": {
            "user_id": "TEXT",
            "tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "created_at": "TIMESTAMP",
            "updated_at": "TIMESTAMP",
        },
        "primary_key": ["user_id", "tmdb_id", "media_type"],
        "shards": 3,
    },
    "user_not_interested": {
        "columns": {
            "user_id": "TEXT",
            "tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "created_at": "TIMESTAMP",
            "updated_at": "TIMESTAMP",
        },
        "primary_key": ["user_id", "tmdb_id", "media_type"],
        "shards": 3,
    },
    "user_wishlist": {
        "columns": {
            "user_id": "TEXT",
            "tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "created_at": "TIMESTAMP",
            "updated_at": "TIMESTAMP",
        },
        "primary_key": ["user_id", "tmdb_id", "media_type"],
        "shards": 6,
    },
    # One immutable row per member list page, including later Watch next card batches (#525).
    # The three title arrays align; positions are one-based within this page, after missing titles are removed.
    "user_list_exposure": {
        "columns": {
            "user_id": "TEXT",
            "list_id": "TEXT",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "updated_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "surface": "TEXT NOT NULL CHECK (surface IN ('discover','watch-next'))",
            "ordering": "TEXT NOT NULL",
            "ordering_flags": "OBJECT(DYNAMIC)",
            "sort": "TEXT NOT NULL",
            "sort_requested": "TEXT",
            "for_you": "BOOLEAN NOT NULL",
            "for_you_applied": "BOOLEAN NOT NULL",
            "filters": "OBJECT(IGNORED)",
            "country": "TEXT NOT NULL",
            "services": "ARRAY(INTEGER)",
            "taste_key_version": "TEXT NOT NULL",
            "page": "INTEGER",
            "batch": "TEXT NOT NULL CHECK (batch IN ('page','cards'))",
            "title_keys": "ARRAY(BIGINT)",
            "positions": "ARRAY(INTEGER)",
            "taste_matches": "ARRAY(INTEGER)",
            "personal_order_flag_mode": "TEXT",
            "personal_order_fallback_reason": "TEXT",
            "personal_order_payload_build_time": "TIMESTAMP WITH TIME ZONE",
            "personal_order_model_hash": "TEXT",
            "personal_order_snapshot_version": "TEXT",
            "personal_order_groups": "ARRAY(INTEGER)",
            "personal_order_mix_placed": "ARRAY(BOOLEAN)",
            "watch_next_tiers": "ARRAY(TEXT)",
            "today_first_100": "ARRAY(BIGINT)",
            "personal_order_first_100": "ARRAY(BIGINT)",
        },
        "primary_key": ["user_id", "list_id"],
        "clustered_by": "user_id",
        "shards": 6,
        "timestamps": False,
    },
    "user_score": {
        "columns": {
            "user_id": "TEXT",
            "tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "score": "INTEGER",
            "review": "TEXT",
            "created_at": "TIMESTAMP",
            "updated_at": "TIMESTAMP",
        },
        "primary_key": ["user_id", "tmdb_id", "media_type"],
        "shards": 6,
    },
    # A member's score for part of a show (#759): a season, an episode, or a part with its episode range, such as an
    # anime cour (S1 E1-12). Apart from user_score, which holds whole movies and shows and feeds taste, fingerprints
    # and recommendations; nothing reads these for those. tmdb_id is the show. score_key names the part in TMDB's
    # numbering when it was scored: "s<season>" for a season, "e<episode id>" for an episode (the TMDB episode id, so a
    # renumbered episode keeps its score), "p:s<season>e<first>-<last>[,...]" for a part. season_number and
    # episode_number are what the member saw; ranges is a part's JSON list of {season, firstEpisode, lastEpisode}.
    # label is the source's own name of a part, such as a MyAnimeList entry's title; NULL for the rest.
    "user_episode_score": {
        "columns": {
            "user_id": "TEXT",
            "tmdb_id": "INTEGER",
            "score_key": "TEXT",
            "scope": "TEXT NOT NULL CHECK (scope IN ('season','episode','part'))",
            "season_number": "INTEGER",
            "episode_number": "INTEGER",
            "episode_tmdb_id": "INTEGER",
            "ranges": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
            "label": "TEXT",
            "score": "INTEGER NOT NULL CHECK (score >= 1 AND score <= 10)",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "updated_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        },
        "primary_key": ["user_id", "tmdb_id", "score_key"],
        "clustered_by": "user_id",
        "shards": 6,
        "timestamps": False,
    },
    "user_favorite": {
        "columns": {
            "user_id": "TEXT",
            "tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "created_at": "TIMESTAMP",
            "updated_at": "TIMESTAMP",
        },
        "primary_key": ["user_id", "tmdb_id", "media_type"],
        "shards": 3,
    },
    # One row per time a member watched a movie or an episode
    # (docs/implementation/tracking/data-model.md, ADR 0008). watched_at and watched_at_precision:
    # 'moment' is the instant; 'day' is 00:00:00 UTC of the calendar day and only its date is
    # read; 'unknown' is NULL. origin: 'single' is one watch marked on its own, of an episode or
    # a movie; 'upto', 'season' and 'seen' are group actions (Watched up to here, Mark season, the
    # Seen button) and carry group_id; 'score' is the undated watch that rating a movie records
    # while the movie has no other watch, or that scoring an episode by hand records while no pass
    # has a watch of it (watch_id 'score-e<episode id>'); 'import' carries import_id. A movie
    # watch has no episode columns and pass 1.
    "user_watch_log": {
        "columns": {
            "user_id": "TEXT",
            "watch_id": "TEXT",
            "media_type": "TEXT NOT NULL CHECK (media_type IN ('movie','show'))",
            "tmdb_id": "INTEGER NOT NULL",  # the movie or the show
            "episode_tmdb_id": "INTEGER",  # episode.tmdb_id at the time of the watch
            "season_number": "INTEGER",  # 0 = special
            "episode_number": "INTEGER",
            "watched_at": "TIMESTAMP WITH TIME ZONE",
            "watched_at_precision": "TEXT NOT NULL CHECK (watched_at_precision IN ('moment','day','unknown'))",
            "origin": "TEXT NOT NULL CHECK (origin IN ('single','upto','season','seen','score','import'))",
            "group_id": "TEXT",
            "import_id": "TEXT",  # user_import.id
            "pass": "INTEGER NOT NULL",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "updated_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        },
        "primary_key": ["user_id", "watch_id"],
        "clustered_by": "user_id",
        "shards": 6,
        "timestamps": False,
    },
    # Where a member stands with a title (docs/implementation/tracking/data-model.md, ADR 0009).
    # Only what can't be computed from user_watch_log: no counts and no dates of watches. A show's
    # state is the state machine's. A movie has a row while it has a log row, with state 'seen'
    # and pass 1. A show's empty Not started row also retains its first-insert receipt after
    # logical deletion, fencing delayed INSERTs. List readers filter on state; tracking reads hide empty receipts.
    # seen_press_group and seen_press_from: the Seen press that one more press takes back, and
    # the state it was pressed from. Both NULL when no press stands. seen_question: NULL (not
    # asked), 'open', 'answered'.
    "user_watch_state": {
        "columns": {
            "user_id": "TEXT",
            "tmdb_id": "INTEGER",
            "media_type": "TEXT CHECK (media_type IN ('movie','show'))",
            "insert_token": "TEXT",  # immutable first-insert receipt; retained through logical show-state removal
            "state": "TEXT NOT NULL CHECK (state IN ('not_started','watching','on_hold','dropped','seen'))",
            "state_changed_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "pass": "INTEGER NOT NULL",
            "seen_press_group": "TEXT",
            "seen_press_from": "TEXT",
            "rate_prompt_dismissed_at": "TIMESTAMP WITH TIME ZONE",
            "seen_question": "TEXT",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "updated_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        },
        "primary_key": ["user_id", "tmdb_id", "media_type"],
        "clustered_by": "user_id",
        "shards": 3,
        "timestamps": False,
    },
    # ============================
    # ===== Search embeddings (f/search/embed_titles) =====
    # ============================
    # The vocabulary of the terms_bm25f_v1 sparse vectors. A term keeps its id forever.
    "search_terms": {
        "columns": {
            "term": "TEXT",
            "id": "INTEGER",
        },
        "primary_key": ["term"],
        "shards": 4,
    },
    # Each Qdrant point's embedding input hash, to skip titles whose text didn't change.
    "search_embedding_inputs": {
        "columns": {
            "point_id": "BIGINT",
            "input_hash": "TEXT",
            "embedded_at": "TIMESTAMP",
        },
        "primary_key": ["point_id"],
        "shards": 4,
    },
    # Checkpoints and the next term id, as JSON.
    "search_embedding_state": {
        "columns": {
            "name": "TEXT",
            "value": "TEXT",
        },
        "primary_key": ["name"],
        "shards": 1,
    },
    # ============================
    # ===== Search indexes (f/search/build_indexes) =====
    # ============================
    # One row per build with its file list (manifest, JSON), plus the row build_id = 'current'
    # that holds the manifest of the build the webapp loads. The files are in the blob table
    # search_index_files.
    "search_index_builds": {
        "columns": {
            "build_id": "TEXT",
            "status": "TEXT",
            "manifest": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
            "started_at": "TIMESTAMP",
            "finished_at": "TIMESTAMP",
        },
        "primary_key": ["build_id"],
        "shards": 1,
    },
    # ============================
    # ===== Webapp: combined search (goodwatch-webapp/app/server/combined-search) =====
    # ============================
    # The paid query model's kill switch. One row, id 'paid'.
    "search_control": {
        "columns": {
            "id": "TEXT",
            "halted": "BOOLEAN NOT NULL",
        },
        "primary_key": ["id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
        "rows": [{"id": "paid", "halted": False}],
    },
    "search_interpretations": {
        "columns": {
            "cache_key": "TEXT",
            "attempt_id": "TEXT NOT NULL",
            "status": "TEXT NOT NULL",
            "contract": "TEXT NOT NULL",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "ciphertext": "TEXT INDEX OFF",
        },
        "primary_key": ["cache_key"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # Append-only estimates and adjustments. SUM(amount_nano) is accounted spend.
    # Settlements stay in the original estimate's UTC budget window.
    "search_spending": {
        "columns": {
            # NULL historical rows belong to the JEV allowance; paid overflow has its own pool.
            "budget_pool": "TEXT",
            "attribution": "OBJECT(STRICT) AS (version INTEGER, consumer TEXT, surface TEXT, trigger TEXT, actor_kind TEXT, search_id TEXT, reported_by TEXT)",
            "id": "TEXT",
            "attempt_id": "TEXT NOT NULL",
            "cache_key": "TEXT NOT NULL",
            "event": "TEXT NOT NULL",
            "budget_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "amount_nano": "BIGINT NOT NULL",
            "price_version": "TEXT",
            "evidence": "TEXT INDEX OFF",
        },
        "primary_key": ["id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    "search_history": {
        "columns": {
            "interpretation_provider": "TEXT",
            "interpretation_model": "TEXT",
            "overflow_reason": "TEXT",
            "attribution": "OBJECT(STRICT) AS (version INTEGER, consumer TEXT, surface TEXT, trigger TEXT, actor_kind TEXT, search_id TEXT, reported_by TEXT)",
            "id": "TEXT",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "account_id": "TEXT",
            "ciphertext": "TEXT INDEX OFF",
            "elapsed_ms": "INTEGER NOT NULL",
            "charged_nano": "BIGINT NOT NULL",
            "outcome": "TEXT NOT NULL",
            "reason": "TEXT",
            # Why today's ranking served a search while SEARCH_RANKING_MODE=on (the new ranking serves otherwise).
            # Values: lesser known, basic search, index not loaded, encoder not ready, encoder queue full, timeout,
            # error. NULL when the new ranking served, and for every search in modes off and shadow.
            "ranker_fallback": "TEXT",
            # The ranking that produced the served list.
            "ranker_version": "TEXT",
            # Milliseconds per stage of the served search, for example {"reading": 612.4, "ranking": 180.2,
            # "display": 21.5}. IGNORED: the keys can change without a schema change, and they aren't indexed.
            "stage_ms": "OBJECT(IGNORED)",
        },
        "primary_key": ["id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # One row per search that shadow mode saw (SEARCH_RANKING_MODE=shadow). history_id joins search_history.id.
    # The query text isn't stored here. Everything derived from it (the encoded texts, reference names, profile
    # terms) is in ciphertext, sealed with SEARCH_STORAGE_KEY like search_history.ciphertext.
    "search_shadow": {
        "columns": {
            "id": "TEXT",
            "history_id": "TEXT",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            # ranked, skipped or failed; reason says why a search was skipped or failed.
            "outcome": "TEXT NOT NULL",
            "reason": "TEXT",
            "served_ranker_version": "TEXT",
            "ranker_version": "TEXT",
            "build_id": "TEXT",
            # general, non_english or reference
            "route": "TEXT",
            "lesser_known": "BOOLEAN",
            # Keys (movie:<tmdb id>, show:<tmdb id>, person:<tmdb id>) of the served list's first 50 rows, in order.
            "served_keys": "ARRAY(TEXT)",
            # The new ranking's list (at most 50), in order, with its blended scores.
            "ranked_keys": "ARRAY(TEXT)",
            "ranked_scores": "ARRAY(DOUBLE)",
            "pool_size": "INTEGER",
            # Milliseconds per stage of the new ranking, plus display (its display fields) and waited (queue
            # before it ran).
            "stage_ms": "OBJECT(IGNORED)",
            # Each Qdrant request: {name, queries, serverMs, wallMs}.
            "rounds": "ARRAY(OBJECT(IGNORED))",
            "ciphertext": "TEXT INDEX OFF",
        },
        "primary_key": ["id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # ============================
    # ===== Webapp: share lists and public profiles (docs/implementation/share-lists/README.md) =====
    # ============================
    # Deletes are soft: rows get deleted_at (and released_at for renamed handles), and every read filters them out.
    # Ranked share cards and imported collections. items is in source/rank order.
    "user_list": {
        "columns": {
            "collection_metadata": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
            "id": "TEXT",
            "user_id": "TEXT NOT NULL",
            "title": "TEXT NOT NULL",
            "prompt_id": "TEXT",
            "design": "TEXT NOT NULL",
            "theme": "TEXT NOT NULL",
            "signature": "TEXT",
            "items": "ARRAY(OBJECT(STRICT) AS (media_type TEXT, tmdb_id BIGINT))",
            "visibility": "TEXT NOT NULL",
            # Who can comment on the list (Talk, section 10): everyone | following | off; NULL reads as everyone.
            "comments": "TEXT",
            "remixed_from": "TEXT",
            "content_hash": "TEXT NOT NULL",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "updated_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "deleted_at": "TIMESTAMP WITH TIME ZONE",
        },
        "primary_key": ["id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    "user_profile": {
        "columns": {
            "user_id": "TEXT",
            "handle": "TEXT NOT NULL",
            "display_name": "TEXT",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "updated_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "deleted_at": "TIMESTAMP WITH TIME ZONE",
        },
        "primary_key": ["user_id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    "discord_together": {
        "columns": {
            "session_id": "TEXT",
            "guild_id": "TEXT",
            "channel_id": "TEXT",
            "message_id": "TEXT",
            "starter_id": "TEXT",
            "type": "TEXT",
            "mood": "TEXT",
            "status": "TEXT",
            "decided_tmdb_id": "INTEGER",
            "decided_media_type": "TEXT",
            "participant_count": "INTEGER",
            "created_at": "TIMESTAMP WITH TIME ZONE",
            "ended_at": "TIMESTAMP WITH TIME ZONE",
        },
        "primary_key": ["session_id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # One monthly leaderboard decision per server and UTC month, claimed before posting so a changed channel or a
    # lost Discord response never produces a second post. outcome: NULL while claimed (in flight, or uncertain if it
    # stays NULL), 'posted' with message_id, or 'quiet' when no category had ten eligible members.
    "discord_leaderboard_month": {
        "columns": {
            "guild_id": "TEXT",
            "period_start": "TIMESTAMP WITH TIME ZONE",
            "claimed_at": "TIMESTAMP WITH TIME ZONE",
            "outcome": "TEXT",
            "message_id": "TEXT",
        },
        "primary_key": ["guild_id", "period_start"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    "discord_guild": {
        "columns": {
            "guild_id": "TEXT",
            "country": "TEXT",
            "service_ids": "ARRAY(INTEGER)",
            "digest_channel_id": "TEXT",
            "updated_by": "TEXT",
            "updated_at": "TIMESTAMP WITH TIME ZONE",
        },
        "primary_key": ["guild_id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # Crate has no unique index on non-key columns, so handles are claimed here: the handle is the key, and an
    # insert with ON CONFLICT DO NOTHING lets exactly one person claim it. A handle renamed away from (released_at)
    # or of a deleted account (deleted_at) is on hold for 90 days before anyone else can claim it.
    "user_handle": {
        "columns": {
            "handle": "TEXT",
            "user_id": "TEXT NOT NULL",
            "claimed_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "released_at": "TIMESTAMP WITH TIME ZONE",
            "deleted_at": "TIMESTAMP WITH TIME ZONE",
        },
        "primary_key": ["handle"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # Member corrections. Source imports do not write these tables.
    "catalog_correction": {
        "columns": {
            "id": "TEXT", "entity_kind": "TEXT", "tmdb_id": "BIGINT",
            "target": 'OBJECT(STRICT) AS ("personId" BIGINT, "creditTmdbId" BIGINT, "creditMediaType" TEXT, "seasonNumber" INTEGER, "episodeNumber" INTEGER, "providerId" BIGINT, "offerType" TEXT, country TEXT)', "field": "TEXT", "op": "TEXT",
            "value": "TEXT INDEX OFF", "old_value": "TEXT INDEX OFF",
            "status": "TEXT", "member_id": "TEXT", "reviewer": "TEXT",
            "report_id": "TEXT", "source_link": "TEXT",
            "created_at": "TIMESTAMP WITH TIME ZONE", "updated_at": "TIMESTAMP WITH TIME ZONE",
        },
        "primary_key": ["id"], "shards": 1, "timestamps": False, "replicas": "0-1",
    },
    "catalog_correction_event": {
        "columns": {
            "id": "TEXT", "correction_id": "TEXT", "action": "TEXT",
            "actor": "TEXT", "at": "TIMESTAMP WITH TIME ZONE", "details": "TEXT INDEX OFF",
        },
        "primary_key": ["id"], "shards": 1, "timestamps": False, "replicas": "0-1",
    },
    # Private feedback evidence; schema applied manually via f/sync/init/cratedb (#763).
    "feedback_report": {
        "columns": {
            "id": "TEXT",
            "kind": "TEXT NOT NULL",
            "message": "TEXT NOT NULL",
            "payload": "OBJECT(IGNORED)",
            "metadata": "OBJECT(IGNORED)",
            "member_id": "TEXT",
            "sender_email": "TEXT INDEX OFF",
            "status": "TEXT NOT NULL DEFAULT 'new'",
            "discord_message_id": "TEXT",
            "discord_thread_id": "TEXT",
            "dedupe_key": "TEXT",
            "duplicate_count": "INTEGER NOT NULL DEFAULT 1",
            "updated_at": "TIMESTAMP WITH TIME ZONE",
            "handled_by": "TEXT",
            "correction_id": "TEXT",
            "has_screenshot": "BOOLEAN NOT NULL DEFAULT false",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        },
        "primary_key": ["id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # What the owner did on the webapp's /admin pages: one line per action, written before it runs. `detail` is JSON
    # with what Undo needs; members appear by id only, never by name or address.
    "admin_action": {
        "columns": {
            "id": "TEXT",
            "actor": "TEXT NOT NULL",
            "action": "TEXT NOT NULL",
            "target": "TEXT NOT NULL",
            "detail": "TEXT INDEX OFF",
            "state": "TEXT NOT NULL",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "undone_at": "TIMESTAMP WITH TIME ZONE",
        },
        "primary_key": ["id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    "feedback_screenshot": {
        "columns": {
            "report_id": "TEXT",
            "data": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
            "content_type": "TEXT NOT NULL",
            "bytes": "INTEGER",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        },
        "primary_key": ["report_id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # A member's uploaded profile photo (docs/implementation/member-profile/README.md): one 512 px WebP, base64, as
    # doc.social_image stores its images. `version` changes with every upload and is part of the photo's URL.
    "user_avatar": {
        "columns": {
            "user_id": "TEXT",
            "data": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
            "bytes": "INTEGER",
            "version": "TEXT NOT NULL",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        },
        "primary_key": ["user_id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # An explicitly selected Google profile picture. The consent revision isolates earlier
    # choices and concurrent fetches. Uploaded photos remain in user_avatar.
    "user_provider_avatar": {
        "columns": {
            "user_id": "TEXT",
            "consent": "TEXT",
            "source": "TEXT INDEX OFF",
            "signed_in_at": "LONG NOT NULL",
            "retry_at": "LONG NOT NULL",
            "version": "TEXT",
            "data": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
        },
        "primary_key": ["user_id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    "user_block": {
        "columns": {
            "blocker_id": "TEXT NOT NULL",
            "blocked_id": "TEXT NOT NULL",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        },
        "primary_key": ["blocker_id", "blocked_id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    "user_share_visit": {
        "columns": {
            "visitor_id": "TEXT",
            "owner_id": "TEXT",
            "source": "TEXT",
            "item": "TEXT",
            "landed_at": "TIMESTAMP WITH TIME ZONE",
            "titles": "ARRAY(TEXT)",
            "first_title": "TEXT",
            "profile_opened": "BOOLEAN",
            "invitee_id": "TEXT",
        },
        "primary_key": ["visitor_id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    "user_badge_activity": {
        "columns": {
            "user_id": "TEXT",
            "event_id": "TEXT",
            "kind": "TEXT",
            "logged_at": "TIMESTAMP WITH TIME ZONE",
            "by_import": "BOOLEAN",
            "payload": "TEXT",
            "processed_at": "TIMESTAMP WITH TIME ZONE",
        },
        "primary_key": ["user_id", "event_id"],
        "clustered_by": "user_id",
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    "user_badge": {
        "columns": {
            "user_id": "TEXT",
            "badge": "TEXT",
            "have": "INTEGER",
            "step": "INTEGER",
            "titles": "ARRAY(TEXT)",
            "updated_at": "TIMESTAMP WITH TIME ZONE",
        },
        "primary_key": ["user_id", "badge"],
        "clustered_by": "user_id",
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    "user_badge_step": {
        "columns": {
            "user_id": "TEXT",
            "badge": "TEXT",
            "step": "INTEGER",
            "reached_at": "TIMESTAMP WITH TIME ZONE",
            "seen_at": "TIMESTAMP WITH TIME ZONE",
            "by_import": "BOOLEAN",
        },
        "primary_key": ["user_id", "badge", "step"],
        "clustered_by": "user_id",
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    "user_badge_launch": {
        "columns": {
            "user_id": "TEXT",
            "created_at": "TIMESTAMP WITH TIME ZONE",
            "active": "BOOLEAN",
            "inbox_line": "TEXT",
            "opened_at": "TIMESTAMP WITH TIME ZONE",
        },
        "primary_key": ["user_id"],
        "clustered_by": "user_id",
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    "badge_generation": {
        "columns": {
            "name": "TEXT",
            "cohort": "TEXT",
            "launched_at": "TIMESTAMP WITH TIME ZONE",
        },
        "primary_key": ["name"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    "badge_rarity": {
        "columns": {
            "badge": "TEXT",
            "step": "INTEGER",
            "earners": "INTEGER",
            "active": "INTEGER",
            "percent": "DOUBLE",
            "measured_at": "TIMESTAMP WITH TIME ZONE",
            "needs_review": "BOOLEAN",
        },
        "primary_key": ["badge", "step"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # Leaderboards: each member's count per category and period (week, month, season), written by the webapp's
    # hourly board job, so a board can show movement since the period before.
    "leaderboard_value": {
        "columns": {
            "period": "TEXT",
            "period_start": "TIMESTAMP WITH TIME ZONE",
            "category": "TEXT",
            "user_id": "TEXT",
            "value": "INTEGER",
            "updated_at": "TIMESTAMP WITH TIME ZONE",
        },
        "primary_key": ["period", "period_start", "category", "user_id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # Inbox: one gathered line per member, kind, object and UTC day, written by the webapp's producers (follows,
    # badge steps, later Talk replies and reactions). Newly available titles are read live and never stored.
    "user_inbox": {
        "columns": {
            "user_id": "TEXT NOT NULL",
            "id": "TEXT NOT NULL",
            "kind": "TEXT NOT NULL",
            # What the line is about: badge:<badge>:<step> or the Talk post; empty for follows. Not "object", a
            # reserved word in CrateDB.
            "subject": "TEXT",
            "actor_ids": "ARRAY(TEXT)",
            # actor id -> the emoji they reacted with, reaction lines only. IGNORED: any emoji may appear, and
            # dynamic keys would become columns.
            "reactions": "OBJECT(IGNORED)",
            "counts": "BOOLEAN NOT NULL",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "updated_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "read_at": "TIMESTAMP WITH TIME ZONE",
        },
        "primary_key": ["user_id", "id"],
        "clustered_by": "user_id",
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # The Weekly email's sent log, so a restart or a second process never sends a week twice.
    "user_weekly_email": {
        "columns": {
            "user_id": "TEXT NOT NULL",
            "week": "TEXT NOT NULL",
            "sent_at": "TIMESTAMP WITH TIME ZONE",
            "lines": "INTEGER",
            "state": "TEXT NOT NULL",
        },
        "primary_key": ["user_id", "week"],
        "clustered_by": "user_id",
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # Delivered Weekly email picks. TitleKey includes the media type. Slot 0 is the lead, 1–3 are posters.
    "user_weekly_pick": {
        "columns": {
            "user_id": "TEXT NOT NULL",
            "week": "TEXT NOT NULL",
            "slot": "INTEGER NOT NULL",
            "title_key": "LONG NOT NULL",
        },
        "primary_key": ["user_id", "week", "slot"],
        "clustered_by": "user_id",
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # The premieres (docs/streaming-hints.md) the Weekly email told a member about. An email never tells a title's
    # arrival on one of these services after that.
    "user_weekly_premiere": {
        "columns": {
            "user_id": "TEXT NOT NULL",
            "title_key": "LONG NOT NULL",
            "week": "TEXT NOT NULL",
            "service_ids": "ARRAY(INTEGER)",
        },
        "primary_key": ["user_id", "title_key"],
        "clustered_by": "user_id",
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # Community activity: each rating, rule-2 finish, public share list, review and live badge step, recorded once.
    # The id is the once-per rule (rated:movie:603, finished:show:95396:1, list:<id>, review:movie:603,
    # badge:<badge>:<step>), so writes are idempotent. No score, text or visibility: those are read fresh, so a privacy
    # change or a removed score shows on the next read. Rows older than 90 days are deleted nightly.
    "member_event": {
        "columns": {
            "user_id": "TEXT NOT NULL",
            "id": "TEXT NOT NULL",
            "kind": "TEXT NOT NULL",
            "media_type": "TEXT",
            "tmdb_id": "INTEGER",
            # The list id, or badge:<badge>:<step>. Not "object", a reserved word in CrateDB.
            "subject": "TEXT",
            "occurred_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        },
        "primary_key": ["user_id", "id"],
        "clustered_by": "user_id",
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    "user_follow": {
        "columns": {
            "follower_id": "TEXT NOT NULL",
            "followee_id": "TEXT NOT NULL",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        },
        "primary_key": ["follower_id", "followee_id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # Talk (docs/implementation/community-talk/README.md, section 2): replies to reviews, and discussions on
    # episodes and share lists. `body` holds the words (the spec's `text`) and `check_result` the write-time check (the spec's
    # `check`, a reserved word in Crate). Every row soft-deletes; account deletion blanks `body`.
    "talk_post": {
        "columns": {
            "id": "TEXT NOT NULL",
            "user_id": "TEXT NOT NULL",
            "media_type": "TEXT",
            "tmdb_id": "INTEGER",
            "episode_tmdb_id": "INTEGER",
            "season_number": "INTEGER",
            "episode_number": "INTEGER",
            "list_id": "TEXT",
            "parent": "TEXT",
            "source": "TEXT",
            "body": "TEXT NOT NULL",
            "spoiler": "TEXT NOT NULL",
            "state": "TEXT NOT NULL",
            "check_result": "OBJECT(DYNAMIC)",
            "written_at": "TIMESTAMP WITH TIME ZONE",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "edited_at": "TIMESTAMP WITH TIME ZONE",
            "deleted_at": "TIMESTAMP WITH TIME ZONE",
            "hidden_at": "TIMESTAMP WITH TIME ZONE",
            "hidden_by": "TEXT",
        },
        "primary_key": ["id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # A review's publication beside its words in user_score.review: pending (imported, unanswered) | private | live |
    # held | hidden. published_at is set once, when it first goes live.
    "talk_review": {
        "columns": {
            "user_id": "TEXT NOT NULL",
            "media_type": "TEXT NOT NULL",
            "tmdb_id": "INTEGER NOT NULL",
            "published_at": "TIMESTAMP WITH TIME ZONE",
            "spoiler": "TEXT NOT NULL",
            "state": "TEXT NOT NULL",
            "source": "TEXT NOT NULL",
            "check_result": "OBJECT(DYNAMIC)",
            "written_at": "TIMESTAMP WITH TIME ZONE",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "edited_at": "TIMESTAMP WITH TIME ZONE",
            "deleted_at": "TIMESTAMP WITH TIME ZONE",
            "hidden_at": "TIMESTAMP WITH TIME ZONE",
            "hidden_by": "TEXT",
        },
        "primary_key": ["user_id", "media_type", "tmdb_id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # One reaction (any emoji) per member per post; target is review:<user>:<media_type>:<tmdb_id> or post:<id>.
    "talk_reaction": {
        "columns": {
            "target": "TEXT NOT NULL",
            "user_id": "TEXT NOT NULL",
            "reaction": "TEXT NOT NULL",
            "target_user_id": "TEXT NOT NULL",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        },
        "primary_key": ["target", "user_id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # Activity reactions from tracking launch. Keep the first score-gap verdict, never the scores.
    "badge_activity_reaction": {
        "columns": {
            "user_id": "TEXT NOT NULL",
            "target": "TEXT NOT NULL",
            "reactor": "TEXT NOT NULL",
            "apart": "BOOLEAN NOT NULL",
            "claimed_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        },
        "primary_key": ["user_id", "target", "reactor"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # Hide for me: a post one member chose not to see, undoable.
    "talk_hidden": {
        "columns": {
            "user_id": "TEXT NOT NULL",
            "target": "TEXT NOT NULL",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        },
        "primary_key": ["user_id", "target"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # The first review chips (badges spec, First review chip; #826): one row per title (scope 'title', subject
    # movie:603) for its "First review" and one per member (scope 'member', subject the member id) for "New here".
    # Claimed once, by primary key, the moment a review first goes live, so two reviews in the same second can't
    # both be first. Never moved: a deleted review sets ended_at and nobody inherits the chip. published_at is the
    # review's own, so a later review by the same member doesn't pick the chip back up. scored: the review carried a
    # score (Coming for you).
    "talk_first_review": {
        "columns": {
            "scope": "TEXT NOT NULL",
            "subject": "TEXT NOT NULL",
            "user_id": "TEXT NOT NULL",
            "media_type": "TEXT NOT NULL",
            "tmdb_id": "INTEGER NOT NULL",
            "published_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "scored": "BOOLEAN NOT NULL",
            "claimed_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "ended_at": "TIMESTAMP WITH TIME ZONE",
        },
        "primary_key": ["scope", "subject"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    "user_discord_link": {
        "columns": {
            "discord_user_id": "TEXT",
            "user_id": "TEXT NOT NULL",
            "discord_username": "TEXT",
            "linked_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "deleted_at": "TIMESTAMP WITH TIME ZONE",
        },
        "primary_key": ["discord_user_id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # ============================
    # ===== Webapp: Connect import credentials (goodwatch-webapp/app/server/imports) =====
    # ============================
    # Encrypted short-lived connect credentials, separate from the import journal.
    "user_import_connection": {
        "columns": {
            "id": "TEXT NOT NULL",
            "user_id": "TEXT NOT NULL",
            "slot": "INTEGER NOT NULL",
            "payload": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
            "cleanup_at": "TIMESTAMP WITH TIME ZONE",
            "lease_until": "TIMESTAMP WITH TIME ZONE NOT NULL",
        },
        "primary_key": ["user_id", "slot"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # ============================
    # ===== Webapp: Import journal (IMDb and native imports) =====
    # ============================
    # One row per uploaded file or fetched account snapshot. status: preview (nothing written to user_score yet), running, done, failed, undone.
    # counts is the preview's outcome counts as JSON text. added, updated, kept and failed count what the apply
    # wrote. updated_at is the apply's heartbeat: the webapp instance that applies the import sets it from Crate's
    # clock every 10 seconds, and a running import whose heartbeat is older than 60 seconds has stalled and can be
    # resumed by either instance. confirmed_at is written to user_score.created_at/updated_at by this import, which
    # is how the apply recognises its own writes after an interruption.
    "user_import": {
        "columns": {
            "id": "TEXT",
            "user_id": "TEXT NOT NULL",
            "source": "TEXT NOT NULL",
            "status": "TEXT NOT NULL",
            "file_name": "TEXT",
            "conflict_choice": "TEXT",
            "counts": "TEXT NOT NULL",
            "processed": "INTEGER NOT NULL",
            "total": "INTEGER NOT NULL",
            "added": "INTEGER NOT NULL",
            "updated": "INTEGER NOT NULL",
            "kept": "INTEGER NOT NULL",
            "failed": "INTEGER NOT NULL",
            "without_fingerprint": "INTEGER",
            "error": "TEXT",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "updated_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            "confirmed_at": "TIMESTAMP WITH TIME ZONE",
            "finished_at": "TIMESTAMP WITH TIME ZONE",
            # Native Letterboxd/Trakt imports. Nullable so IMDb imports keep their current shape.
            "options": "TEXT INDEX OFF",
            "warnings": "TEXT INDEX OFF",
            "kinds": "TEXT INDEX OFF",
            "file_hash": "TEXT",
        },
        "primary_key": ["id"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
    # One row per data row of the file, in file order. The source observation (IMDb ID, rating, date rated) is kept
    # apart from the effective GoodWatch rating in user_score.
    # outcome: new, update, unchanged, conflict, unmatched, unsupported, invalid.
    # current_score is the member's GoodWatch rating when the preview was made.
    # apply_state: NULL (nothing written), added, updated, kept (the GoodWatch rating stayed), failed (retry), undone.
    # prior_score and applied_score are set when the import writes the rating: what undo restores, and what it must
    # still find in user_score to do so. A later import reads applied_score to tell its own ratings from the member's.
    "user_import_item": {
        "columns": {
            "import_id": "TEXT NOT NULL",
            "row_index": "INTEGER NOT NULL",
            "user_id": "TEXT NOT NULL",
            "imdb_id": "TEXT",
            "title": "TEXT",
            "year": "INTEGER",
            "title_type": "TEXT",
            "raw_rating": "TEXT",
            "imdb_score": "INTEGER",
            "date_rated": "TEXT",
            "outcome": "TEXT NOT NULL",
            "reason": "TEXT",
            "tmdb_id": "BIGINT",
            "media_type": "TEXT",
            "current_score": "INTEGER",
            "apply_state": "TEXT",
            "prior_score": "INTEGER",
            "applied_score": "INTEGER",
            "applied_at": "TIMESTAMP WITH TIME ZONE",
            # Native Letterboxd/Trakt source observation and durable per-row journal.
            "kind": "TEXT",
            "source_key": "TEXT",
            # A show's durable watch plan can exceed Crate's column-store text limit.
            "payload": "TEXT INDEX OFF STORAGE WITH (columnstore = false)",
            "season_number": "INTEGER",
            "episode_number": "INTEGER",
            "episode_tmdb_id": "BIGINT",
            "watched_at": "TIMESTAMP WITH TIME ZONE",
            "watched_at_precision": "TEXT",
            "pass": "INTEGER",
            "source_status": "TEXT",
            "watch_id": "TEXT",
            "prior_state": "TEXT",
            "applied_state": "TEXT",
            # What Undo did with a row it had to take back: 'reverted'; 'left' where the member changed or removed it
            # after the import; 'not_restored' where the earlier value can't be put back. 'reverting' while Undo
            # writes the row. NULL before Undo, and for imports undone before Undo recorded it (#664).
            "undo_outcome": "TEXT",
        },
        "primary_key": ["import_id", "row_index"],
        "shards": 1,
        "timestamps": False,
        "replicas": "0-1",
    },
}

# Blob tables: files stored under the SHA-1 of their content, read over HTTP at
# /_blobs/<table>/<sha1>.
BLOB_TABLES = {
    # The search index files, one gzipped JSON file per index (f/search/build_indexes).
    "search_index_files": {"shards": 3},
}


def main():
    pass

# Social discovery owns these tables; its local initializer touches only these four.
from f.social.schema import SOCIAL_SCHEMAS
# Includes social_image: regular-table JPEG copies, owned and retained by social discovery.
SCHEMAS.update(SOCIAL_SCHEMAS)
