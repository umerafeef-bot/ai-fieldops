import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

export default function SkillsContent() {
  const skillCategories = [
    { category: "AI & Automation", skills: ["AI automation workflows", "n8n", "AI-assisted business workflows", "GenAI project development"] },
    { category: "React Native / Mobile", skills: ["React Native", "JavaScript", "React Hooks", "React Navigation", "Expo", "React Native CLI", "Android & iOS builds"] },
    { category: "Backend & APIs", skills: ["Firebase Authentication", "REST API integration", "JSON", "Async data fetching", "App-backend data synchronisation"] },
    { category: "Tools & Practices", skills: ["Git", "GitHub", "UI/UX design", "Unit testing", "Agile", "Remote collaboration"] },
    { category: "Additional", skills: ["Flutter", "Dart", "Unity", "C#", "Three.js"] },
    { category: "Certifications", skills: ["Coursera", "DigiSkills", "Kaggle", "Google"] },
  ]

  return (
    <div>
      <div className="space-y-4 text-center">
        <h3 className="text-2xl font-bold tracking-tighter sm:text-3xl">Skills</h3>
        <p className="mx-auto max-w-[700px] text-muted-foreground md:text-lg/relaxed lg:text-base/relaxed">
          A practical toolkit for building intelligent, connected and reliable software.
        </p>
      </div>
      <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {skillCategories.map((category) => (
          <div key={category.category} className="skill-card">
            <Card className="h-full border-t-4 border-t-primary">
              <CardContent className="p-6">
                <h3 className="mb-4 text-xl font-bold">{category.category}</h3>
                <div className="flex flex-wrap gap-2">
                  {category.skills.map((skill) => <Badge key={skill} variant="secondary" className="text-sm">{skill}</Badge>)}
                </div>
              </CardContent>
            </Card>
          </div>
        ))}
      </div>
    </div>
  )
}
