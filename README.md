# Zovany

Open-source ad profitability software for ecommerce teams.

[**Download the offline calculator**](https://github.com/Moritzbh/zovany/releases/download/v0.1.0-alpha.1/Zovany.html) · [Get the sample CSV](demo/example.csv) · [Watch the 60-second tour](https://github.com/Moritzbh/zovany/releases/download/v0.1.0-alpha.1/zovany-tour-en.mp4) · [Deutsch](docs/DE.md)

![Two sample ads both return four euros per euro spent. Studio contributes €450 and Trail loses €150 after variable costs and ad spend.](docs/cover.png)

Each ad spent €750 and brought in €3,000 after refunds. Studio's variable costs were €1,800. Trail's were €2,400. With zero tax in this example, the difference between the two ads is €600.

Open either **See calculation** link and inspect the numbers. Change a cost in the sample CSV and load it again. The ranking updates from the underlying campaign calculation.

[![Watch the full platform tour, 60 seconds](public/zovany-tour-en-poster.jpg)](https://github.com/Moritzbh/zovany/releases/download/v0.1.0-alpha.1/zovany-tour-en.mp4)

[English platform tour](https://github.com/Moritzbh/zovany/releases/download/v0.1.0-alpha.1/zovany-tour-en.mp4) · [Deutscher Rundgang](https://github.com/Moritzbh/zovany/releases/download/v0.1.0-alpha.1/zovany-rundgang.mp4). These videos include live integrations beyond the offline edition.

## Run it

**Just the calculation.** Download [Zovany.html](https://github.com/Moritzbh/zovany/releases/download/v0.1.0-alpha.1/Zovany.html) or open [docs/index.html](docs/index.html) from a local checkout. Works offline. No account, install or API key. [CSV format](docs/CSV.md).

**The application.** This alpha includes the Next.js application and a local, read-only reporting demo. Use Docker with Compose v2, OpenSSL and a POSIX shell.

```sh
git clone https://github.com/Moritzbh/zovany.git
cd zovany
./start.sh
```

For your own data, open the [self-hosted CSV calculator](http://127.0.0.1:3194/Zovany.html). CSV files stay in the tab. For the sample application, open [the login page](http://127.0.0.1:3194/login). Use `demo@example.test` and the unique password printed by the launcher. Allow time for the initial image build. Select **Profitabilität**, then **30 Tage** and **Alle aufklappen**. The sample shop should show €300 after ads. The app is in German. The standalone calculator is in English.

![Zovany profitability screen with the seven-day report for a sample shop](docs/profit.png)

| What works here | Scope |
| --- | --- |
| Browser calculator | Sample and local CSV, daily and date range views, per-ad breakdown, local notes on sample ads |
| Application demo | Local account, PostgreSQL, 30 days of generated reports, campaign drill-down |
| Platform tour | Shows the wider product including connected services. Those require separate setup and credentials. |

Live imports, ad changes, billing, email, AI services and scheduled jobs are outside the supported demo. Some navigation items lead to features that need integrations. There is no hosted account included. Use fictional data in the application. This is a local preview and has not been cleared for internet-facing deployment.

## For developers

[Local setup and troubleshooting](docs/LOCAL.md) · [Architecture](docs/ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

Run `node --test demo/test.cjs` to test the calculator without installing packages. Run `./start.sh test` on a running Compose instance to check authentication and reports. Use `./start.sh stop` to stop it without deleting data.

The next priorities are a German calculator, a CSV mapping preview and stronger regression tests for returns. [Suggest a change](https://github.com/Moritzbh/zovany/issues).

## License

Application code is licensed under [AGPL-3.0-only](LICENSE). See [third-party notices](THIRD_PARTY.md) for fonts, dependencies and media.
