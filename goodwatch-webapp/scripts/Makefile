# How and when to run these: docs/sitemap.md.
SITEMAP_DIR := ../public/sitemaps

.PHONY: sitemaps sitemaps-checked sitemaps-test index-record streaming-study streaming-study-test

# Writes the sitemap files straight into public/sitemaps, unchecked.
sitemaps:
	uv run create_sitemaps.py

# The weekly command: writes the files to a temporary directory, checks every listed URL against the live site
# (about 50 minutes), and replaces public/sitemaps only when all of them pass. A failed run changes nothing and
# keeps its files for a look.
sitemaps-checked:
	@set -e; \
	new=$$(mktemp -d); \
	uv run create_sitemaps.py --output-dir "$$new"; \
	if ! uv run check_sitemap_urls.py "$$new" --fingerprints "$$new/fingerprints.json"; then \
		echo "Check failed: $(SITEMAP_DIR) is unchanged. The rejected files are in $$new"; \
		exit 1; \
	fi; \
	uv run create_sitemaps.py --output-dir "$$new" --apply-lastmods "$$new/fingerprints.json"; \
	mkdir -p $(SITEMAP_DIR); \
	rm -f $(SITEMAP_DIR)/sitemap*.xml; \
	cp "$$new"/sitemap*.xml $(SITEMAP_DIR)/; \
	rm -rf "$$new"; \
	echo "Replaced $(SITEMAP_DIR). Review with git diff, then commit and push to main."

sitemaps-test:
	python3 -m unittest test_sitemap_query test_sitemap_selection test_sitemap_people test_sitemap_lastmod test_sitemap_blog test_check_sitemap_urls test_sitemap_crate test_sitemap_new test_sitemap_profiles test_sitemap_fingerprint test_sitemap_small_set

# The data of /blog/streaming-by-country-2026 from a fresh, read-only TMDB snapshot (about 5 minutes). Needs the
# Crate variables in .env and TMDB_API_KEY in ../.env. See docs/launch/streaming-study.md.
streaming-study:
	python3 streaming_study.py

streaming-study-test:
	python3 -m unittest test_streaming_study

# Weekly, by hand. See docs/research/discovery-search/index-record.md.
index-record:
	uv run gsc_sample.py
