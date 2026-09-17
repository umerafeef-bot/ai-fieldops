import { Card, CardContent } from "@/components/ui/card"
import { Mail, Phone, Quote } from "lucide-react"

export default function References() {
  const references = [
    {
      name: "Abdul Wahab",
      role: "Senior Flutter Mobile App Developer",
      company: "Nexl Tech",
      note: "Professional Reference — worked together at Nexl Tech",
      email: "abdulwahab@gmail.com",
      phone: "+92 333 1020603",
    },
  ]

  return (
    <section id="references" className="py-20">
      <div className="container px-4 md:px-6 mx-auto">
        <div className="space-y-12">
          <div className="space-y-4 text-center">
            <h2 className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl">References</h2>
            <p className="mx-auto max-w-[700px] text-muted-foreground md:text-xl/relaxed lg:text-base/relaxed xl:text-xl/relaxed">
              People I&apos;ve worked closely with
            </p>
          </div>

          <div className="flex flex-col items-center">
            {references.map((ref, index) => (
              <Card key={index} className="w-full max-w-2xl">
                <CardContent className="p-6">
                  <Quote className="h-8 w-8 text-primary/40 mb-4" />
                  <h3 className="text-xl font-bold">{ref.name}</h3>
                  <p className="text-muted-foreground">
                    {ref.role} · {ref.company}
                  </p>
                  <p className="text-sm text-muted-foreground mt-2">{ref.note}</p>
                  <div className="flex flex-col sm:flex-row gap-4 mt-6">
                    <a
                      href={`mailto:${ref.email}`}
                      className="flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors"
                    >
                      <Mail className="h-4 w-4" /> {ref.email}
                    </a>
                    <a
                      href={`tel:${ref.phone.replace(/\s/g, "")}`}
                      className="flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors"
                    >
                      <Phone className="h-4 w-4" /> {ref.phone}
                    </a>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
