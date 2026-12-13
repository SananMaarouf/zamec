import { defineArrayMember, defineField, defineType } from "sanity";

import { AutoSlugInput } from "../components/auto-slug-input";
import { DOCUMENT_GUIDES } from "../lib/document-guides";
import { englishText, type I18nStringItem } from "../lib/slug";

export const postType = defineType({
  name: "post",
  type: "document",
  description: DOCUMENT_GUIDES.post,
  fields: [
    defineField({
      name: "title",
      type: "internationalizedArrayString",
    }),
    defineField({
      name: "slug",
      type: "slug",
      description:
        "Fills itself from the English title. Only edit it if you need a different URL.",
      options: {
        source: (doc) => englishText(doc.title as I18nStringItem[]),
        maxLength: 96,
      },
      components: { input: AutoSlugInput },
    }),
    defineField({
      name: "seoDescription",
      title: "SEO description",
      type: "internationalizedArrayText",
      description:
        "The sentence shown under the title in Google results and when the link is shared. Aim for 120–160 characters; search engines cut longer text. Leave empty to use the opening of the post text.",
      validation: (rule) =>
        rule
          .custom((items: any) =>
            Array.isArray(items) &&
            items.some((item) => (item?.value?.length ?? 0) > 160)
              ? "One of these is longer than 160 characters — search results and link previews will cut it off."
              : true
          )
          .warning(),
    }),
    defineField({
      name: "mainImage",
      title: "Cover image",
      type: "image",
      description:
        "Shown on the index page and at the top of the post. Leave empty to use the first gallery image.",
      options: {
        hotspot: true,
      },
      fields: [
        {
          name: "alt",
          type: "string",
          title: "Alternative Text",
          description:
            "Describes the picture for screen readers and search engines.",
          validation: (rule) =>
            rule
              .custom((value: any) =>
                value
                  ? true
                  : "No alternative text: screen readers and search engines cannot tell what this image shows."
              )
              .warning(),
        },
      ],
    }),
    defineField({
      name: "images",
      title: "Gallery images",
      type: "array",
      description:
        "Add one or more images. Visitors can click an image to view it larger.",
      of: [
        defineArrayMember({
          type: "image",
          options: { hotspot: true },
          fields: [
            {
              name: "alt",
              type: "string",
              title: "Alternative Text",
              description:
                "Describes the picture for screen readers and search engines.",
              validation: (rule) =>
                rule
                  .custom((value: any) =>
                    value
                      ? true
                      : "No alternative text: screen readers and search engines cannot tell what this image shows."
                  )
                  .warning(),
            },
          ],
        }),
      ],
    }),
    defineField({
      name: "details",
      title: "Details",
      type: "internationalizedArrayText",
      description:
        'The short text that sits directly under the images: the materials. Around 150 characters, 250 at most. The years have their own fields below (Produced at and Exhibited at), so they are not written here. Line breaks are kept, so a longer list of materials can run over two lines:\n\n"glazed stoneware and wood,\nhoggstabb"',
      validation: (rule) =>
        rule
          .custom((items: any) =>
            Array.isArray(items) &&
            items.some((item) => (item?.value?.length ?? 0) > 250)
              ? "One of these is longer than 250 characters — this line is meant to be read at a glance under the images."
              : true
          )
          .warning(),
    }),
    defineField({
      name: "size",
      title: "Size",
      type: "string",
      description:
        'Physical size of the work, for example "97 × 233 × 86 cm". Shown on the line under the details, the same in both languages.',
      validation: (rule) =>
        rule
          .custom((value: any) =>
            typeof value === "string" && value.length > 40
              ? "That is long for a size line — it sits under the details in small type."
              : true
          )
          .warning(),
    }),
    defineField({
      name: "categories",
      type: "array",
      of: [{ type: "reference", to: { type: "category" } }],
    }),
    defineField({
      name: "producedAt",
      title: "Produced at",
      type: "number",
      description:
        "The year the work was made, written as four digits (2024) — the production year only. Shown at the right edge of the details line under the images, and the newest works are listed first.",
      validation: (rule) =>
        rule
          .integer()
          .min(1900)
          .max(2100)
          .warning("That does not look like four-digit year."),
    }),
    defineField({
      name: "displayedAt",
      title: "Displayed at",
      type: "number",
      hidden: true,
      readOnly: true,
      deprecated: {
        reason:
          "Use the Exhibited at list instead. It records each exhibition's year, name, location and description, and only the entries you leave visible are shown on the post page.",
      },
    }),
    defineField({
      name: "exhibitedAt",
      title: "Exhibited at",
      type: "array",
      description:
        "Every exhibition this work has been part of, one entry each. The entries keep the order you put them in on the post page. Use the switch on an entry to keep it here without showing it on the site.",
      of: [
        defineArrayMember({
          type: "object",
          name: "exhibition",
          fields: [
            defineField({
              name: "year",
              title: "Year",
              type: "number",
              description:
                "The year the exhibition took place, written as four digits (2024).",
              validation: (rule) =>
                rule
                  .required()
                  .integer()
                  .min(1900)
                  .max(2100)
                  .error("Enter a four-digit year, for example 2024."),
            }),
            defineField({
              name: "nameTranslations",
              title: "Exhibition name",
              type: "internationalizedArrayString",
              description:
                'The name of the exhibition in English and Norwegian Bokmål, for example "Hidden Stone". Fill at least one language. If one is empty, the post page falls back to the other language, then to any older plain-text name.',
              validation: (rule) =>
                rule.custom((items: any, context: any) => {
                  const hasTranslation =
                    Array.isArray(items) &&
                    items.some(
                      (item) =>
                        typeof item?.value === "string" &&
                        item.value.trim() !== "",
                    );
                  const legacyName = context?.parent?.name;
                  const hasLegacy =
                    typeof legacyName === "string" && legacyName.trim() !== "";
                  return hasTranslation || hasLegacy
                    ? true
                    : "Add the exhibition name in at least one language.";
                }),
            }),
            defineField({
              name: "name",
              title: "Exhibition name (legacy)",
              type: "string",
              hidden: true,
              readOnly: true,
            }),
            defineField({
              name: "descriptionTranslations",
              title: "Description",
              type: "internationalizedArrayText",
              description:
                "Optional longer text about the exhibition in English and Norwegian Bokmål. If one language is empty, the post page falls back to the other language, then to any older plain-text description. Line breaks are kept.",
            }),
            defineField({
              name: "description",
              title: "Description (legacy)",
              type: "text",
              hidden: true,
              readOnly: true,
            }),
            defineField({
              name: "locationTranslations",
              title: "Location",
              type: "internationalizedArrayString",
              description:
                'Where the exhibition took place, in English and Norwegian Bokmål, for example "Hoggstabb" or "Oslo". If one language is empty, the post page falls back to the other language, then to any older plain-text location.',
            }),
            defineField({
              name: "location",
              title: "Location (legacy)",
              type: "string",
              hidden: true,
              readOnly: true,
            }),
            defineField({
              name: "visible",
              title: "Show on site",
              type: "boolean",
              description:
                "On by default. Switch it off to keep this entry in the Studio but hide it from the post page.",
              initialValue: true,
            }),
          ],
          preview: {
            select: {
              names: "nameTranslations",
              legacyName: "name",
              locations: "locationTranslations",
              legacyLocation: "location",
              year: "year",
              visible: "visible",
            },
            prepare({ names, legacyName, locations, legacyLocation, year, visible }) {
              const name =
                englishText(names as I18nStringItem[] | null) ||
                (typeof legacyName === "string" ? legacyName.trim() : "");
              const location =
                englishText(locations as I18nStringItem[] | null) ||
                (typeof legacyLocation === "string"
                  ? legacyLocation.trim()
                  : "");
              const title = [name, year ? `(${year})` : ""]
                .filter(Boolean)
                .join(" ");
              const subtitle = [location, visible === false ? "Hidden" : ""]
                .filter(Boolean)
                .join(" · ");
              return { title: title || "Exhibition", subtitle };
            },
          },
        }),
      ],
    }),
    defineField({
      name: "body",
      title: "Body",
      type: "internationalizedArrayBlockContent",
      description:
        "The longer text under the Details line: what the work is about, in your own words — around 500 characters.",
    }),
  ],

  preview: {
    select: {
      titles: "title",
      media: "coalesce(mainImage, images[0])",
    },
    prepare(selection) {
      const { titles } = selection;
      // Extract the first title from the internationalized array
      const title = Array.isArray(titles) && titles.length > 0
        ? titles[0].value
        : "Untitled";
      return { title, media: selection.media };
    },
  },
});
