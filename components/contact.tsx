import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Github, Linkedin, Mail, MapPin } from "lucide-react"

export default function Contact() {
  const contactInfo = [
    { icon: <Mail className="h-6 w-6 text-primary" />, title: "Email", value: "umerafeef@gift.edu.pk", link: "mailto:umerafeef@gift.edu.pk" },
    { icon: <MapPin className="h-6 w-6 text-primary" />, title: "Location", value: "Gujranwala, Pakistan", link: "https://maps.google.com/?q=Gujranwala,Pakistan" },
  ]

  return (
    <div className="w-full bg-muted/30">
      <section id="contact" className="py-20">
        <div className="container mx-auto px-4 md:px-6">
          <div className="space-y-12">
            <div className="space-y-4 text-center">
              <h2 className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl">Get In Touch</h2>
              <p className="mx-auto max-w-[700px] text-muted-foreground md:text-xl/relaxed lg:text-base/relaxed xl:text-xl/relaxed">Have a project or opportunity in mind? I&apos;d love to hear from you.</p>
            </div>
            <div className="mt-12 grid grid-cols-1 gap-8 lg:grid-cols-3">
              <div className="lg:col-span-2"><Card><CardContent className="p-6"><form action="https://formspree.io/f/xanoenzo" method="POST" className="space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><div className="space-y-2"><label htmlFor="name" className="text-sm font-medium">Name</label><Input id="name" name="name" placeholder="Your name" required /></div><div className="space-y-2"><label htmlFor="email" className="text-sm font-medium">Email</label><Input id="email" name="email" type="email" placeholder="Your email" required /></div></div>
                <div className="space-y-2"><label htmlFor="subject" className="text-sm font-medium">Subject</label><Input id="subject" name="subject" placeholder="Subject of your message" required /></div>
                <div className="space-y-2"><label htmlFor="message" className="text-sm font-medium">Message</label><Textarea id="message" name="message" placeholder="Your message" className="min-h-[150px]" required /></div>
                <Button type="submit" className="w-full">Send Message</Button>
              </form></CardContent></Card></div>
              <div className="space-y-6">
                {contactInfo.map((info) => <Card key={info.title}><CardContent className="flex items-start gap-4 p-6"><div className="mt-1 rounded-full bg-primary/10 p-3">{info.icon}</div><div><h3 className="font-medium">{info.title}</h3><a href={info.link} className="break-all text-muted-foreground transition-colors hover:text-primary" target={info.title === "Location" ? "_blank" : undefined} rel={info.title === "Location" ? "noopener noreferrer" : undefined}>{info.value}</a></div></CardContent></Card>)}
                <Card><CardContent className="p-6"><h3 className="mb-2 font-medium">Connect with me</h3><p className="mb-4 text-sm text-muted-foreground">Find me on these platforms</p><div className="flex gap-4">
                  <Button variant="outline" size="icon" asChild><a href="https://linkedin.com/in/umer-afeef-2068023b3" target="_blank" rel="noopener noreferrer"><Linkedin className="h-5 w-5" /><span className="sr-only">LinkedIn</span></a></Button>
                  <Button variant="outline" size="icon" asChild><a href="https://github.com/umerafeef-bot" target="_blank" rel="noopener noreferrer"><Github className="h-5 w-5" /><span className="sr-only">GitHub</span></a></Button>
                  <Button variant="outline" size="icon" asChild><a href="mailto:umerafeef@gift.edu.pk"><Mail className="h-5 w-5" /><span className="sr-only">Email</span></a></Button>
                </div></CardContent></Card>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
