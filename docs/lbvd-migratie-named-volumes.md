# Migratie naar named volumes (pwndocnew)

Eenmalige migratie. Vóór deze wijziging stonden de database in een anoniem Docker-volume
en de rapporttemplates en backups alleen in de backend-container. Een `docker compose down`
of een rebuild kon die data (ogenschijnlijk) laten verdwijnen. `docker-compose.prod.local.yml`
gebruikt nu named volumes: `pwndoc_mongo-data`, `pwndoc_mongo-config`,
`pwndoc_report-templates` en `pwndoc_backups`.

Alle commando's als root op `pwndocnew.lbvd.kantoor`, in `/root/pwndoc`.
Reken op ongeveer 15 minuten downtime; doe het buiten werktijd en meld het vooraf.

## 0. Voorbereiding

- VM-snapshot gemaakt (rollback-pad).
- Variabelen voor de rest van de procedure:

```bash
cd /root/pwndoc
DC="docker compose -f docker-compose.yml -f docker-compose.prod.local.yml -p pwndoc"
M=/root/pwndoc-migratie-$(date +%F); mkdir -p "$M"
OLD_DB=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data/db"}}{{.Name}}{{end}}{{end}}' pwndoc-mongodb-1)
OLD_CFG=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data/configdb"}}{{.Name}}{{end}}{{end}}' pwndoc-mongodb-1)
echo "$OLD_DB $OLD_CFG" | tee "$M/oude-volumes.txt"
```

## 1. Backup en referentiecijfers (stack draait nog)

```bash
docker exec pwndoc-mongodb-1 mongodump --db pwndoc --archive --gzip > "$M/pwndoc.archive.gz"
docker exec pwndoc-mongodb-1 mongo pwndoc --quiet --eval 'db.getCollectionNames().forEach(c => print(c, db[c].countDocuments({})))' | tee "$M/counts-voor.txt"
docker cp pwndoc-pwndoc-backend-1:/app/report-templates "$M/report-templates"
docker cp pwndoc-pwndoc-backend-1:/app/backup "$M/backup" 2>/dev/null || echo "geen backup-map"
ls -la "$M" "$M/report-templates"
```

Controleer dat `pwndoc.archive.gz` niet leeg is en dat alle templates in `$M/report-templates` staan.

## 2. Stack stoppen en nieuwe code ophalen

```bash
$DC stop
git fetch origin && git checkout main && git pull   # of de PR-branch als die nog niet gemerged is
```

Gebruik `stop`, niet `down`: zo blijven de oude containers en volumes herkenbaar.

## 3. Databasevolumes kopiëren

```bash
docker volume create pwndoc_mongo-data
docker volume create pwndoc_mongo-config
docker run --rm -v "$OLD_DB":/from:ro -v pwndoc_mongo-data:/to --entrypoint cp mongo:4.2.15 -a /from/. /to/
docker run --rm -v "$OLD_CFG":/from:ro -v pwndoc_mongo-config:/to --entrypoint cp mongo:4.2.15 -a /from/. /to/
```

Compose meldt straks dat deze volumes "not created by Docker Compose" zijn; die waarschuwing is onschuldig.

## 4. Opnieuw bouwen en starten

```bash
$DC up -d --build --force-recreate
$DC ps
```

## 5. Templates en backups terugzetten

```bash
docker cp "$M/report-templates/." pwndoc-pwndoc-backend-1:/app/report-templates/
[ -d "$M/backup" ] && docker cp "$M/backup/." pwndoc-pwndoc-backend-1:/app/backup/
```

## 6. Controleren

```bash
docker exec pwndoc-mongodb-1 mongo pwndoc --quiet --eval 'db.getCollectionNames().forEach(c => print(c, db[c].countDocuments({})))' > "$M/counts-na.txt"
diff "$M/counts-voor.txt" "$M/counts-na.txt" && echo "Aantallen identiek"
docker inspect -f '{{range .Mounts}}{{.Name}} -> {{.Destination}}{{"\n"}}{{end}}' pwndoc-mongodb-1 pwndoc-pwndoc-backend-1
```

In de webinterface:
- Inloggen werkt (iedereen moet opnieuw inloggen: de JWT-secrets worden bij een nieuwe container opnieuw gegenereerd).
- Audits zijn aanwezig; Data → Templates toont alle templates.
- Genereer een rapport én een managementrapportage van een bestaande audit.

Test daarna dat de data een herstart overleeft: `$DC down && $DC up -d` en controleer opnieuw.

## Rollback

- Snel: VM-snapshot terugzetten.
- Zonder snapshot: oude compose-bestand terugzetten (`git checkout <vorige commit> -- docker-compose.prod.local.yml`)
  en `mongorestore --archive --gzip --drop < "$M/pwndoc.archive.gz"` in de mongo-container.

## Opruimen (pas na een paar weken)

De oude anonieme volumes (zie `$M/oude-volumes.txt`) blijven staan. Verwijder ze pas als alles stabiel is:
`docker volume rm <naam>`. Gebruik nooit `docker volume prune` of `docker compose down -v`.
