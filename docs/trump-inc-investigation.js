// Generate Trump Inc Investigation Word document
const fs = require("fs");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  Header, Footer, AlignmentType, HeadingLevel, BorderStyle, WidthType,
  ShadingType, PageNumber, ExternalHyperlink
} = require("docx");

const border = { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" };
const borders = { top: border, bottom: border, left: border, right: border };

function usd(amount) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(amount);
}

const doc = new Document({
  styles: {
    default: { document: { run: { font: "Arial", size: 24, color: "000000" } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 24, font: "Arial", color: "000000" },
        paragraph: { spacing: { before: 360, after: 200 }, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 24, font: "Arial", color: "000000" },
        paragraph: { spacing: { before: 240, after: 120 }, outlineLevel: 1 } },
    ]
  },
  sections: [{
    properties: {
      page: {
        size: { width: 12240, height: 15840 },
        margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 }
      }
    },
    headers: {
      default: new Header({
        children: [new Paragraph({
          children: [new TextRun({ text: "Anti-Corruption Action", font: "Arial", size: 18, color: "666666" })],
          alignment: AlignmentType.RIGHT
        })]
      })
    },
    footers: {
      default: new Footer({
        children: [new Paragraph({
          children: [
            new TextRun({ text: "Trump Inc Investigation — Page ", font: "Arial", size: 18, color: "666666" }),
            new TextRun({ children: [PageNumber.CURRENT], font: "Arial", size: 18, color: "666666" })
          ],
          alignment: AlignmentType.CENTER
        })]
      })
    },
    children: [
      // Title
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({ text: "Trump Inc", size: 24, font: "Arial" })]
      }),
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({ text: "Follow the Money", size: 24, font: "Arial" })]
      }),
      new Paragraph({
        spacing: { after: 400 },
        children: [new TextRun({ text: "An Investigative Summary by Anti-Corruption Action", size: 24, font: "Arial" })]
      }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({ text: "Published April 2026", size: 24, font: "Arial", color: "666666" })]
      }),
      new Paragraph({
        spacing: { after: 400 },
        children: [new TextRun({
          text: "This document summarizes the financial relationships between mega-donors, Trump-aligned political action committees, and policy outcomes during the Trump presidency. All data is sourced from FEC filings, White House financial disclosures, executive orders, and investigative journalism. This database documents correlations that warrant public scrutiny; it does not allege illegality.",
          size: 24, font: "Arial"
        })]
      }),

      // Section 1: Overview
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Overview")] }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "The QPQ Tracker has identified a financial network of 27 entities connected to the Trump presidency, including 9 organizations, 4 PACs, 13 individuals, and 1 think tank. These entities are linked through over $2.5 billion in tracked financial flows and connected to 6 policy outcomes that directly benefited contributors.",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "The pattern is consistent across multiple sectors. Donors contribute to Trump-aligned PACs or inaugural committees. Policy actions follow that directly benefit those donors or their business interests. The scale of these connections is unprecedented in modern American politics.",
          size: 24, font: "Arial"
        })]
      }),

      // Section 2: The Money
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("The Money")] }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "The following table shows the largest documented donations to Trump-aligned entities.",
          size: 24, font: "Arial"
        })]
      }),

      // Donations table
      new Table({
        width: { size: 9360, type: WidthType.DXA },
        columnWidths: [2800, 3000, 3560],
        rows: [
          new TableRow({
            children: [
              new TableCell({
                borders, width: { size: 2800, type: WidthType.DXA },
                shading: { fill: "F0F0F0", type: ShadingType.CLEAR },
                margins: { top: 80, bottom: 80, left: 120, right: 120 },
                children: [new Paragraph({ children: [new TextRun({ text: "Donor", size: 24, font: "Arial" })] })]
              }),
              new TableCell({
                borders, width: { size: 3000, type: WidthType.DXA },
                shading: { fill: "F0F0F0", type: ShadingType.CLEAR },
                margins: { top: 80, bottom: 80, left: 120, right: 120 },
                children: [new Paragraph({ children: [new TextRun({ text: "Recipient", size: 24, font: "Arial" })] })]
              }),
              new TableCell({
                borders, width: { size: 3560, type: WidthType.DXA },
                shading: { fill: "F0F0F0", type: ShadingType.CLEAR },
                margins: { top: 80, bottom: 80, left: 120, right: 120 },
                children: [new Paragraph({ children: [new TextRun({ text: "Amount", size: 24, font: "Arial" })] })]
              }),
            ]
          }),
          ...([
            ["Saudi PIF (via Affinity Partners)", "Jared Kushner", "$2,000,000,000"],
            ["Elon Musk", "Trump Victory Fund", "$250,000,000"],
            ["Timothy Mellon", "MAGA Inc", "$150,000,000"],
            ["Miriam Adelson", "Trump Victory Fund", "$100,000,000"],
            ["Linda McMahon", "Trump Victory Fund", "$20,000,000"],
            ["Steve Wynn", "Trump Victory Fund", "$10,000,000"],
            ["Howard Lutnick", "Trump Inaugural Committee (2025)", "$5,000,000"],
            ["Peter Thiel", "Trump Victory Fund", "$5,000,000"],
          ]).map(([donor, recipient, amount]) =>
            new TableRow({
              children: [
                new TableCell({
                  borders, width: { size: 2800, type: WidthType.DXA },
                  margins: { top: 80, bottom: 80, left: 120, right: 120 },
                  children: [new Paragraph({ children: [new TextRun({ text: donor, size: 24, font: "Arial" })] })]
                }),
                new TableCell({
                  borders, width: { size: 3000, type: WidthType.DXA },
                  margins: { top: 80, bottom: 80, left: 120, right: 120 },
                  children: [new Paragraph({ children: [new TextRun({ text: recipient, size: 24, font: "Arial" })] })]
                }),
                new TableCell({
                  borders, width: { size: 3560, type: WidthType.DXA },
                  margins: { top: 80, bottom: 80, left: 120, right: 120 },
                  children: [new Paragraph({ children: [new TextRun({ text: amount, size: 24, font: "Arial" })] })]
                }),
              ]
            })
          )
        ]
      }),

      new Paragraph({ spacing: { after: 200 }, children: [] }),

      // Section 3: Policy Outcomes
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Policy Outcomes")] }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "The following policy actions have been linked to Trump-aligned donors who benefited from them.",
          size: 24, font: "Arial"
        })]
      }),

      // Crypto Strategic Reserve
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Executive Order on Crypto Strategic Reserve (March 2025)")] }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "Trump signed an executive order establishing a US strategic reserve of Bitcoin and other crypto assets. This directly benefits the Trump family's crypto holdings, including the $TRUMP memecoin (which peaked at $14 billion market cap, with 80% held by the Trump family) and World Liberty Financial (a DeFi platform that raised $550M+ in token sales). The SEC simultaneously dropped enforcement actions against crypto firms, further benefiting these ventures.",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "Beneficiaries documented in database: Donald Trump, $TRUMP Memecoin, World Liberty Financial",
          size: 24, font: "Arial", color: "666666"
        })]
      }),

      // DOGE
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("DOGE Government Restructuring")] }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "Elon Musk donated $250 million to Trump's campaign, then was appointed to lead the Department of Government Efficiency (DOGE). This position gave Musk access to federal contract data and workforce decisions while his companies (Tesla, SpaceX, xAI) receive billions in federal contracts. The conflict of interest is direct and documented.",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "Beneficiary documented in database: Elon Musk",
          size: 24, font: "Arial", color: "666666"
        })]
      }),

      // Saudi Arms Deal
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Saudi Arms Deal ($110 Billion)")] }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "During Trump's first term, a $110 billion arms deal was signed with Saudi Arabia. After leaving office, Jared Kushner's firm Affinity Partners received $2 billion from the Saudi Public Investment Fund, and Steve Mnuchin's Liberty Strategic Capital also received Saudi investment. The timeline is as follows: arms deal during Trump administration, followed by billions flowing to administration officials' private firms after they left government.",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "Beneficiaries documented in database: Jared Kushner, Steve Mnuchin",
          size: 24, font: "Arial", color: "666666"
        })]
      }),

      // Tax Cuts
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Tax Cuts and Jobs Act Extension")] }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "The proposed extension of the 2017 tax cuts disproportionately benefits real estate developers and pass-through business owners. Trump personally benefits through the Trump Organization's structure as a pass-through entity. Multiple mega-donors who contributed to Trump's campaigns also benefit directly from these provisions.",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "Beneficiaries documented in database: Donald Trump, Trump Organization",
          size: 24, font: "Arial", color: "666666"
        })]
      }),

      // Tariffs
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Trump Tariffs (2025)")] }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "Sweeping tariffs of 145% on China and reciprocal tariffs on most other countries. While initially crashing markets, these tariffs benefit protected domestic industries with connections to the Trump orbit. The tariff announcements also created significant market volatility that benefited those with advance knowledge of policy timing.",
          size: 24, font: "Arial"
        })]
      }),

      // SEC Dropped Enforcement
      new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("SEC Crypto Enforcement Dropped")] }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "Under a Trump-appointed SEC chair (Paul Atkins), the agency dropped enforcement actions against crypto firms and dismissed cases against Coinbase and Ripple. This directly benefits the Trump family's crypto ventures, including the $TRUMP memecoin and World Liberty Financial, which could have faced regulatory scrutiny.",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "Beneficiaries documented in database: $TRUMP Memecoin, World Liberty Financial",
          size: 24, font: "Arial", color: "666666"
        })]
      }),

      // Section 4: Key People
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Key People in the Trump Financial Orbit")] }),

      // Key people table
      new Table({
        width: { size: 9360, type: WidthType.DXA },
        columnWidths: [2400, 6960],
        rows: [
          new TableRow({
            children: [
              new TableCell({
                borders, width: { size: 2400, type: WidthType.DXA },
                shading: { fill: "F0F0F0", type: ShadingType.CLEAR },
                margins: { top: 80, bottom: 80, left: 120, right: 120 },
                children: [new Paragraph({ children: [new TextRun({ text: "Name", size: 24, font: "Arial" })] })]
              }),
              new TableCell({
                borders, width: { size: 6960, type: WidthType.DXA },
                shading: { fill: "F0F0F0", type: ShadingType.CLEAR },
                margins: { top: 80, bottom: 80, left: 120, right: 120 },
                children: [new Paragraph({ children: [new TextRun({ text: "Connection", size: 24, font: "Arial" })] })]
              }),
            ]
          }),
          ...([
            ["Elon Musk", "Donated $250M to Trump campaign. Appointed to lead DOGE. Companies receive billions in federal contracts."],
            ["Timothy Mellon", "Banking heir. Donated $150M+ to MAGA Inc. Largest single political donor in 2024."],
            ["Miriam Adelson", "Donated $100M to Trump Victory Fund. Major pro-Israel and Republican mega-donor."],
            ["Jared Kushner", "Trump son-in-law. Senior Advisor. Post-office firm received $2B from Saudi PIF."],
            ["Peter Thiel", "PayPal/Palantir co-founder. $5M to Trump. Funded JD Vance Senate campaign."],
            ["Steve Wynn", "Casino mogul. $10M to Trump. Forced to register as foreign agent for China lobbying."],
            ["Howard Lutnick", "Cantor Fitzgerald CEO. $5M to inaugural. Commerce Secretary nominee."],
            ["Linda McMahon", "Former WWE CEO. $20M to Trump. Education Secretary nominee."],
            ["Steve Mnuchin", "Treasury Secretary (2017-2021). Post-office firm received Saudi PIF investment."],
          ]).map(([name, connection]) =>
            new TableRow({
              children: [
                new TableCell({
                  borders, width: { size: 2400, type: WidthType.DXA },
                  margins: { top: 80, bottom: 80, left: 120, right: 120 },
                  children: [new Paragraph({ children: [new TextRun({ text: name, size: 24, font: "Arial" })] })]
                }),
                new TableCell({
                  borders, width: { size: 6960, type: WidthType.DXA },
                  margins: { top: 80, bottom: 80, left: 120, right: 120 },
                  children: [new Paragraph({ children: [new TextRun({ text: connection, size: 24, font: "Arial" })] })]
                }),
              ]
            })
          )
        ]
      }),

      new Paragraph({ spacing: { after: 200 }, children: [] }),

      // Section 5: Trump Family Business Conflicts
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Trump Family Business Conflicts")] }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "Unlike previous presidents, Trump did not divest from his businesses. The following entities represent active financial interests during his presidency.",
          size: 24, font: "Arial"
        })]
      }),

      new Table({
        width: { size: 9360, type: WidthType.DXA },
        columnWidths: [3000, 6360],
        rows: [
          new TableRow({
            children: [
              new TableCell({
                borders, width: { size: 3000, type: WidthType.DXA },
                shading: { fill: "F0F0F0", type: ShadingType.CLEAR },
                margins: { top: 80, bottom: 80, left: 120, right: 120 },
                children: [new Paragraph({ children: [new TextRun({ text: "Entity", size: 24, font: "Arial" })] })]
              }),
              new TableCell({
                borders, width: { size: 6360, type: WidthType.DXA },
                shading: { fill: "F0F0F0", type: ShadingType.CLEAR },
                margins: { top: 80, bottom: 80, left: 120, right: 120 },
                children: [new Paragraph({ children: [new TextRun({ text: "Conflict", size: 24, font: "Arial" })] })]
              }),
            ]
          }),
          ...([
            ["Trump Organization", "Private conglomerate with hotels, golf courses, real estate. Revenue $500M+/year. Benefits from tax policy."],
            ["Trump Media (DJT)", "Truth Social parent company. Trump holds majority stake worth billions. Stock price moves on political events."],
            ["$TRUMP Memecoin", "Launched January 2025. Peaked at $14B market cap. Trump family holds 80% of supply. Benefits from crypto deregulation."],
            ["World Liberty Financial", "DeFi platform launched 2024. Raised $550M+ in token sales. Benefits from SEC enforcement pullback."],
            ["Affinity Partners", "Kushner firm. Received $2B from Saudi PIF after Trump left office. Linked to Saudi arms deal."],
            ["Trump International Hotel DC", "Former DC hotel. Served as lobbying venue during first term. Foreign governments paid premium rates."],
          ]).map(([entity, conflict]) =>
            new TableRow({
              children: [
                new TableCell({
                  borders, width: { size: 3000, type: WidthType.DXA },
                  margins: { top: 80, bottom: 80, left: 120, right: 120 },
                  children: [new Paragraph({ children: [new TextRun({ text: entity, size: 24, font: "Arial" })] })]
                }),
                new TableCell({
                  borders, width: { size: 6360, type: WidthType.DXA },
                  margins: { top: 80, bottom: 80, left: 120, right: 120 },
                  children: [new Paragraph({ children: [new TextRun({ text: conflict, size: 24, font: "Arial" })] })]
                }),
              ]
            })
          )
        ]
      }),

      new Paragraph({ spacing: { after: 200 }, children: [] }),

      // Section 6: Quid Pro Quo Pattern
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("The Quid Pro Quo Pattern")] }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "The data reveals a repeating pattern across multiple sectors and actors.",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({
          text: "Step 1 - Donor contributes to Trump-aligned PAC or inaugural committee",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({
          text: "Step 2 - Trump takes office and appoints donors or their allies to key positions",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({
          text: "Step 3 - Executive actions, regulatory changes, or legislation follow that directly benefit the donors",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "Step 4 - In some cases, additional payments flow back to Trump allies after they leave office",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "Examples documented in our database include the following.",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({
          text: "Elon Musk gave $250M, was appointed to run DOGE, and his companies benefit from federal contract oversight he now controls.",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({
          text: "The Saudi PIF invested $2B in Kushner's firm after the Trump administration approved $110B in Saudi arms sales that Kushner personally brokered.",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({
          text: "Trump launched crypto ventures worth billions, then signed executive orders and appointed SEC leadership that deregulated crypto and dropped enforcement actions.",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "Linda McMahon donated $20M, was appointed SBA Administrator in term one, and is now Education Secretary nominee in term two.",
          size: 24, font: "Arial"
        })]
      }),

      // Section 7: Data Sources
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Data Sources")] }),
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({
          text: "Federal Election Commission (FEC) filings via OpenFEC API",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({
          text: "White House financial disclosures and visitor logs",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({
          text: "Executive orders and presidential memoranda (Federal Register)",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({
          text: "Congressional records and vote data (Congress.gov)",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({
          text: "SEC EDGAR corporate filings and enforcement records",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({
          text: "Investigative reporting from ProPublica, NYT, and Washington Post",
          size: 24, font: "Arial"
        })]
      }),
      new Paragraph({
        spacing: { after: 200 },
        children: [new TextRun({
          text: "FARA (Foreign Agents Registration Act) filings",
          size: 24, font: "Arial"
        })]
      }),

      // Footer note
      new Paragraph({
        spacing: { before: 400 },
        children: [new TextRun({
          text: "This investigation is a project of Anti-Corruption Action, a 501(c)(3) nonprofit organization. The interactive version of this data is available at ",
          size: 24, font: "Arial", color: "666666"
        })]
      }),
      new Paragraph({
        children: [new ExternalHyperlink({
          children: [new TextRun({ text: "https://qpqtracker.org/trump-inc", size: 24, font: "Arial", style: "Hyperlink" })],
          link: "https://qpqtracker.org/trump-inc"
        })]
      }),
    ]
  }]
});

Packer.toBuffer(doc).then(buffer => {
  fs.writeFileSync("/sessions/vibrant-optimistic-curie/mnt/Ultimate coder/trump-inc-investigation.docx", buffer);
  console.log("Document written successfully.");
});
