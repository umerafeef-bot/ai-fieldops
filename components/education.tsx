import { Card, CardContent } from "@/components/ui/card"
import { GraduationCap } from "lucide-react"

export default function Education() {
  const education = [
    {
      degree: "BS Computer Science (BS-CS)",
      institution: "GIFT University, Gujranwala",
      period: "January 2023 - January 2027",
      description:
        "Coursework includes Algorithms, Data Structures, and System Design, with a focus on software engineering and cross-platform mobile development.",
    },
    {
      degree: "High School",
      institution: "Beaconhouse School System, Gujranwala",
      period: "January 2011 - January 2022",
      description:
        "Completed pre-university education with a strong emphasis on computer science and mathematics, developing the analytical and problem-solving skills that shaped my path into software development.",
    },
  ]

  return (
    <section id="education" className="py-20">
      <div className="container px-4 md:px-6 mx-auto">
        <div className="space-y-12">
          <div className="space-y-4 text-center">
            <h2 className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl">Education</h2>
            <p className="mx-auto max-w-[700px] text-muted-foreground md:text-xl/relaxed lg:text-base/relaxed xl:text-xl/relaxed">
              My academic background and qualifications
            </p>
          </div>

          <div className="max-w-3xl mx-auto space-y-6">
            {education.map((item, index) => (
              <Card key={index} className="overflow-hidden">
                <CardContent className="p-0">
                  <div className="bg-primary/10 p-6 flex items-center gap-4">
                    <div className="bg-primary/20 p-3 rounded-full">
                      <GraduationCap className="h-8 w-8 text-primary" />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold">{item.degree}</h3>
                      <p className="text-muted-foreground">
                        {item.institution} ({item.period})
                      </p>
                    </div>
                  </div>
                  <div className="p-6">
                    <p className="text-muted-foreground">{item.description}</p>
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
