CREATE TABLE "actions" (
	"id" text PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"isin" text,
	"titre" text NOT NULL,
	"detail" text DEFAULT '' NOT NULL,
	"nature" text DEFAULT 'info' NOT NULL,
	"date_evenement" date,
	"echeance" date,
	"lien" text,
	"statut" text DEFAULT 'nouveau' NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bannis" (
	"ip" text PRIMARY KEY NOT NULL,
	"depuis" timestamp with time zone DEFAULT now() NOT NULL,
	"raison" text DEFAULT '' NOT NULL,
	"pays" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "comptes" (
	"id" text PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"institution" text DEFAULT '' NOT NULL,
	"type" text NOT NULL,
	"devise" text DEFAULT 'EUR' NOT NULL,
	"date_ouverture" date,
	"date_cloture" date,
	"dans_patrimoine" boolean DEFAULT true NOT NULL,
	"ordre" integer DEFAULT 100 NOT NULL,
	"couleur" text,
	"notes" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cours" (
	"symbole" text NOT NULL,
	"instant" timestamp with time zone NOT NULL,
	"valeur" double precision NOT NULL,
	"devise" text DEFAULT '' NOT NULL,
	"resolution" text NOT NULL,
	"source" text DEFAULT '' NOT NULL,
	CONSTRAINT "cours_symbole_instant_pk" PRIMARY KEY("symbole","instant")
);
--> statement-breakpoint
CREATE TABLE "documents_attendus" (
	"id" text PRIMARY KEY NOT NULL,
	"compte_id" text,
	"libelle" text NOT NULL,
	"frequence" text NOT NULL,
	"regle" text NOT NULL,
	"conseil" text DEFAULT '' NOT NULL,
	"dernier_recu" date,
	"actif" boolean DEFAULT true NOT NULL,
	"ordre" integer DEFAULT 100 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "echecs" (
	"ip" text PRIMARY KEY NOT NULL,
	"nombre" integer DEFAULT 0 NOT NULL,
	"dernier" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "instruments" (
	"isin" text PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"type" text NOT NULL,
	"devise" text DEFAULT 'EUR' NOT NULL,
	"ticker_yahoo" text,
	"place" text DEFAULT '' NOT NULL,
	"proxy_ticker" text,
	"notes" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "journal" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"instant" timestamp with time zone DEFAULT now() NOT NULL,
	"ip" text NOT NULL,
	"pays" text DEFAULT '' NOT NULL,
	"region" text DEFAULT '' NOT NULL,
	"ville" text DEFAULT '' NOT NULL,
	"evenement" text NOT NULL,
	"chemin" text DEFAULT '' NOT NULL,
	"agent" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operations_titres" (
	"id" text PRIMARY KEY NOT NULL,
	"compte_id" text NOT NULL,
	"date" date NOT NULL,
	"type" text NOT NULL,
	"isin" text NOT NULL,
	"nom" text DEFAULT '' NOT NULL,
	"quantite" numeric(20, 6) NOT NULL,
	"prix_unitaire" double precision,
	"devise_prix" text DEFAULT 'EUR' NOT NULL,
	"montant_brut_eur" numeric(16, 4),
	"frais_eur" numeric(16, 4),
	"montant_net_eur" numeric(16, 4),
	"taux_eur" double precision,
	"source" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reglages" (
	"cle" text PRIMARY KEY NOT NULL,
	"valeur" jsonb NOT NULL,
	"maj_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "revenus_reguliers" (
	"id" serial PRIMARY KEY NOT NULL,
	"libelle" text NOT NULL,
	"compte_id" text NOT NULL,
	"montant" numeric(16, 4) NOT NULL,
	"devise" text DEFAULT 'EUR' NOT NULL,
	"jour_du_mois" integer NOT NULL,
	"type" text DEFAULT 'salaire' NOT NULL,
	"actif" boolean DEFAULT true NOT NULL,
	"depuis" date,
	"notes" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" text PRIMARY KEY NOT NULL,
	"compte_id" text NOT NULL,
	"date" date NOT NULL,
	"date_valeur" date,
	"montant" numeric(16, 4) NOT NULL,
	"devise" text NOT NULL,
	"montant_eur" numeric(16, 4) NOT NULL,
	"taux_eur" double precision,
	"type" text NOT NULL,
	"categorie" text DEFAULT '' NOT NULL,
	"libelle" text NOT NULL,
	"libelle_brut" text DEFAULT '' NOT NULL,
	"contrepartie_compte_id" text,
	"groupe_transfert" text,
	"isin" text,
	"source" text DEFAULT '' NOT NULL,
	"source_ligne" text DEFAULT '' NOT NULL,
	"estime" boolean DEFAULT false NOT NULL,
	"saisie_manuelle" boolean DEFAULT false NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "valeurs_parts" (
	"isin" text NOT NULL,
	"date" date NOT NULL,
	"valeur" double precision NOT NULL,
	"source" text DEFAULT '' NOT NULL,
	CONSTRAINT "valeurs_parts_isin_date_pk" PRIMARY KEY("isin","date")
);
--> statement-breakpoint
CREATE TABLE "valorisations" (
	"compte_id" text NOT NULL,
	"instant" timestamp with time zone NOT NULL,
	"valeur_eur" double precision NOT NULL,
	"investi_eur" double precision,
	"resolution" text NOT NULL,
	CONSTRAINT "valorisations_compte_id_instant_pk" PRIMARY KEY("compte_id","instant")
);
--> statement-breakpoint
ALTER TABLE "operations_titres" ADD CONSTRAINT "operations_titres_compte_id_comptes_id_fk" FOREIGN KEY ("compte_id") REFERENCES "public"."comptes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operations_titres" ADD CONSTRAINT "operations_titres_isin_instruments_isin_fk" FOREIGN KEY ("isin") REFERENCES "public"."instruments"("isin") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revenus_reguliers" ADD CONSTRAINT "revenus_reguliers_compte_id_comptes_id_fk" FOREIGN KEY ("compte_id") REFERENCES "public"."comptes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_compte_id_comptes_id_fk" FOREIGN KEY ("compte_id") REFERENCES "public"."comptes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cours_symbole_res" ON "cours" USING btree ("symbole","resolution","instant");--> statement-breakpoint
CREATE INDEX "journal_instant" ON "journal" USING btree ("instant");--> statement-breakpoint
CREATE INDEX "journal_ip" ON "journal" USING btree ("ip");--> statement-breakpoint
CREATE INDEX "ops_titres_compte_isin" ON "operations_titres" USING btree ("compte_id","isin","date");--> statement-breakpoint
CREATE INDEX "transactions_compte_date" ON "transactions" USING btree ("compte_id","date");--> statement-breakpoint
CREATE INDEX "transactions_date" ON "transactions" USING btree ("date");--> statement-breakpoint
CREATE INDEX "transactions_groupe" ON "transactions" USING btree ("groupe_transfert");