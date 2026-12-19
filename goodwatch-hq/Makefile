# server environment

.PHONY: upgrade-windmill
upgrade-windmill:
	@echo "Upgrading to latest windmill version on all hosts..."
	cd ansible && ansible-playbook -i hosts.ini upgrade.yml

.PHONY: setup-cronjobs
setup-cronjobs:
	@echo "Setting up cronjobs on all hosts..."
	cd ansible && ansible-playbook -i hosts.ini cron.yml

.PHONY: secure-vps
secure-vps:
	@echo "Auditing VPS security..."
	cd ansible && ansible-playbook -i hosts.ini secure-vps.yml

# Run from a machine whose SSH key reaches the new hosts, not from hq: the
# playbook is what gives hq access. Example: make setup-worker HOSTS=worker4,worker5
.PHONY: setup-worker
setup-worker:
	@test -n "$(HOSTS)" || { echo "Set HOSTS, for example HOSTS=worker4,worker5"; exit 1; }
	cd ansible && uvx --from ansible-core ansible-playbook -i hosts.ini setup-worker.yml -e target=$(HOSTS)
