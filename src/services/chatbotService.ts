import Groq from 'groq-sdk';

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

export interface ConversationState {
  currentQuestion: number;
  responses: Record<string, string>;
  awaitingFollowUp?: boolean;
  lastQuestionKey?: string;
}

export const QUESTIONS = [
  {
    key: 'name',
    text: 'Hello! Welcome to MyDigiCard! 🎉 I\'m here to help you create your personalized digital business card. Let\'s start with the basics - what\'s your name?',
    followUp: 'Great! Nice to meet you, {response}! 😊',
    type: 'required',
    validation: 'name'
  },
  {
    key: 'businessName',
    text: 'What\'s the name of your business or company?',
    followUp: 'Excellent! {response} sounds like a great business! 🏢',
    type: 'required',
    validation: 'business_name'
  },
  {
    key: 'businessAddress',
    text: 'What\'s your business address? This will help people find you easily! 📍',
    followUp: 'Perfect! I\'ve noted down your location. 📋',
    type: 'required',
    validation: 'address'
  },
  {
    key: 'companyStartDate',
    text: 'When did you start your company? You can tell me the year or month/year - whatever you\'re comfortable sharing! 📅',
    followUp: 'That\'s great! {response} - what an exciting journey it must have been! 🚀',
    type: 'optional',
    validation: 'date'
  },
  {
    key: 'websiteUrl',
    text: 'Do you have a business website? If yes, please share the link. If not, just say "no website" or "skip" and we\'ll move on! 🌐',
    followUp: 'Great! I\'ve added your website to your digital card. 💻',
    type: 'optional',
    validation: 'url'
  },
  {
    key: 'additionalPhone',
    text: 'Do you have any additional phone numbers you\'d like to include on your card? (Like a landline, secondary mobile, etc.) You can say "no other phone" or "skip" if not needed. 📞',
    followUp: 'Got it! I\'ve added that contact information. 📱',
    type: 'optional',
    validation: 'phone'
  },
  {
    key: 'companyDescription',
    text: 'Tell me about your company! What does your business do? Give me a brief description that you\'d like potential customers to know. ✨',
    followUp: 'That sounds amazing! Your business description really captures what you do. 👏',
    type: 'required',
    validation: 'description'
  },
  {
    key: 'businessNature',
    text: 'What\'s the nature of your business? (For example: Retail, Services, Manufacturing, Technology, Healthcare, etc.) 🏷️',
    followUp: 'Perfect! That helps categorize your business nicely. 📊',
    type: 'required',
    validation: 'business_category'
  },
  {
    key: 'specialities',
    text: 'What are your specialties or areas of expertise? What makes you stand out from the competition? 🌟',
    followUp: 'Impressive! Those specialties will definitely make you stand out! ⭐',
    type: 'required',
    validation: 'specialties'
  },
  {
    key: 'products',
    text: 'What products or services do you offer? Tell me about your main offerings! 📦',
    followUp: 'Excellent! Your product/service range looks comprehensive. 🎯',
    type: 'required',
    validation: 'products_services'
  },
  {
    key: 'galleryImages',
    text: 'Finally, would you like to add any images to your Digital Card Gallery? You can describe them or say "no images" or "skip" if you prefer to add them later! 🖼️',
    followUp: 'Perfect! Your digital card is almost ready! 🎨',
    type: 'optional',
    validation: 'gallery'
  }
];

export class ChatbotService {
  
  async analyzeUserResponse(userMessage: string, questionKey: string, questionType: string): Promise<{
    isValidResponse: boolean;
    sanitizedResponse?: string;
    enhancedResponse?: string;
    needsClarification: boolean;
    clarificationMessage?: string;
    isSkip: boolean;
    isQuestionAboutQuestion: boolean;
    responseToQuestion?: string;
  }> {
    try {
      const question = QUESTIONS.find(q => q.key === questionKey);
      const completion = await groq.chat.completions.create({
        messages: [
          {
            role: "system",
            content: `You are an AI assistant helping to analyze user responses for a digital business card creation process. 

Current question: "${question?.text}"
Question type: ${questionType}
Validation type: ${question?.validation}

Analyze the user's response and return a JSON object with these fields:
- isValidResponse: boolean (true if it's a proper answer to the question - be strict here)
- sanitizedResponse: string (cleaned version of their response, removing unnecessary words, fixing typos)
- enhancedResponse: string (only for description/specialties - make it more professional while keeping the meaning)
- needsClarification: boolean (true if response is unclear, incomplete, or doesn't properly answer the question)
- clarificationMessage: string (what to ask for clarification if needed)
- isSkip: boolean (true if user wants to skip)
- isQuestionAboutQuestion: boolean (true if user is asking what the question means)
- responseToQuestion: string (explanation of what the question means)

IMPORTANT VALIDATION RULES:
- For "name": Must be a person's name (not business name, not single letters)
- For "businessName": Must be an actual business/company name
- For "businessAddress": Must be a real address (not just city or "here")
- For "companyStartDate": Must include year, can have month/year or just year
- For "websiteUrl": Must be a valid URL format or clear skip intent
- For "additionalPhone": Must be a phone number or clear skip intent
- For "companyDescription": Must be descriptive (not just "good business")
- For "businessNature": Must be a proper business category
- For "specialities": Must list actual specialties/expertise
- For "products": Must list actual products or services
- For "galleryImages": Can be description or skip intent

Examples:
- "What does this question mean?" → isQuestionAboutQuestion: true
- "I don't understand" → isQuestionAboutQuestion: true  
- "no other phone" / "no website" / "skip" → isSkip: true
- Single word answers for complex questions → needsClarification: true
- Unclear/incomplete answers → needsClarification: true
- "John" for name → isValidResponse: true
- "J" for name → needsClarification: true
- "Good business" for description → needsClarification: true

Be strict about what constitutes a valid response. If unclear, set needsClarification to true.

Return only valid JSON.`
          },
          {
            role: "user",
            content: `User response: "${userMessage}"`
          }
        ],
        model: "llama-3.3-70b-versatile",
        temperature: 0.3,
        max_tokens: 500,
      });

      const responseText = completion.choices[0]?.message?.content;
      if (!responseText) {
        throw new Error('No response from AI');
      }

      return JSON.parse(this.sanitizeJSON(responseText));
    } catch (error) {
      console.error('Error analyzing user response:', error);
      // Fallback logic - be more conservative
      const lowerMessage = userMessage.toLowerCase();
      const isSkipRequest = lowerMessage.includes('skip') || lowerMessage.includes('no other') || lowerMessage.includes('no website') || lowerMessage.includes('no images');
      const isQuestionRequest = lowerMessage.includes('what does') || lowerMessage.includes('don\'t understand') || lowerMessage.includes('what mean') || lowerMessage.includes('explain');
      
      // Be strict about what constitutes a valid response in fallback
      const isVeryShort = userMessage.trim().length < 2;
      const isSingleWord = userMessage.trim().split(' ').length === 1 && !isSkipRequest;
      
      return {
        isValidResponse: !isSkipRequest && !isQuestionRequest && !isVeryShort && (!isSingleWord || questionKey === 'name'),
        sanitizedResponse: userMessage.trim(),
        needsClarification: isVeryShort || (isSingleWord && questionKey !== 'name'),
        isSkip: isSkipRequest,
        isQuestionAboutQuestion: isQuestionRequest,
        responseToQuestion: 'This question is asking for information about your business to include in your digital card.'
      };
    }
  }

  private sanitizeJSON(jsonString: string): string {
    // Remove any leading/trailing text before/after the JSON object
    const jsonStart = jsonString.indexOf('{');
    const jsonEnd = jsonString.lastIndexOf('}');
    if (jsonStart === -1 || jsonEnd === -1) {
      throw new Error('No JSON object found');
    }
    const jsonSubstring = jsonString.substring(jsonStart, jsonEnd + 1);
    
    // Replace single quotes with double quotes and fix common issues
    let sanitized = jsonSubstring.replace(/'/g, '"');
    
    // Remove trailing commas before closing braces/brackets
    sanitized = sanitized.replace(/,\s*}/g, '}').replace(/,\s*]/g, ']');
    
    return sanitized;
  }

  async generateContextualResponse(userMessage: string, conversationState: ConversationState, analysisResult: any): Promise<string> {
    const currentQuestion = QUESTIONS[conversationState.currentQuestion];
    
    // Handle question about question
    if (analysisResult.isQuestionAboutQuestion && analysisResult.responseToQuestion) {
      return `${analysisResult.responseToQuestion}\n\nLet me ask again: ${currentQuestion?.text}`;
    }

    // Handle skip requests
    if (analysisResult.isSkip) {
      if (currentQuestion?.type === 'required') {
        return `I understand you'd prefer to skip this, but this information is important for your digital card. Could you please provide at least a brief answer? If you're unsure what to say, I can help guide you! 😊`;
      } else {
        return `No problem! We can skip that for now. You can always add it later! 😊`;
      }
    }

    // Handle need for clarification
    if (analysisResult.needsClarification && analysisResult.clarificationMessage) {
      return analysisResult.clarificationMessage;
    }

    // Handle invalid responses with custom clarification
    if (!analysisResult.isValidResponse && !analysisResult.isSkip) {
      const questionKey = currentQuestion?.key;
      let clarificationText = "Could you please provide a more detailed answer? ";
      
      switch (questionKey) {
        case 'name':
          clarificationText = "Please provide your full name (first and last name) for your digital card. 😊";
          break;
        case 'businessName':
          clarificationText = "What's the actual name of your business or company? 🏢";
          break;
        case 'businessAddress':
          clarificationText = "Please provide your complete business address including street, city, and state/country. 📍";
          break;
        case 'companyStartDate':
          clarificationText = "When did you start your company? Please provide at least the year (e.g., '2020' or 'January 2020'). 📅";
          break;
        case 'companyDescription':
          clarificationText = "Please tell me more about what your business does. A few sentences would be great! ✨";
          break;
        case 'businessNature':
          clarificationText = "What type of business is it? For example: Technology, Retail, Healthcare, Consulting, etc. 🏷️";
          break;
        case 'specialities':
          clarificationText = "What are you particularly good at? What services or expertise do you specialize in? 🌟";
          break;
        case 'products':
          clarificationText = "What specific products or services do you offer to your customers? 📦";
          break;
        default:
          clarificationText = "Could you please provide more details for this question? 😊";
      }
      
      return clarificationText;
    }

    // Generate positive acknowledgment for valid responses
    try {
      const completion = await groq.chat.completions.create({
        messages: [
          {
            role: "system",
            content: `You are a friendly MyDigiCard assistant. The user just provided a valid answer: "${analysisResult.sanitizedResponse || userMessage}" to the question about ${currentQuestion?.key}. 

Generate a brief, encouraging acknowledgment (1-2 sentences max) that:
1. Acknowledges their answer positively
2. Shows enthusiasm about their business
3. Does NOT ask the next question (that will be sent separately)

Be warm, professional, and use appropriate emojis. Keep it conversational and engaging.`
          },
          {
            role: "user",
            content: analysisResult.sanitizedResponse || userMessage
          }
        ],
        model: "llama-3.3-70b-versatile",
        temperature: 0.7,
        max_tokens: 150,
      });

      return completion.choices[0]?.message?.content || "Great! Thanks for that information. 😊";
    } catch (error) {
      console.error('Error generating contextual response:', error);
      return currentQuestion?.followUp?.replace('{response}', analysisResult.sanitizedResponse || userMessage) || "Thanks for that information! 😊";
    }
  }

  async generateResponse(userMessage: string, conversationState: ConversationState): Promise<string> {
    const currentQuestion = QUESTIONS[conversationState.currentQuestion];
    
    if (!currentQuestion) {
      return "Thank you for completing all questions!";
    }

    // Analyze the user's response
    const analysisResult = await this.analyzeUserResponse(
      userMessage, 
      currentQuestion.key, 
      currentQuestion.type
    );

    // Generate contextual response
    return await this.generateContextualResponse(userMessage, conversationState, analysisResult);
  }

  async generateFinalMessage(responses: Record<string, string>, userId: string): Promise<string> {
    try {
      const completion = await groq.chat.completions.create({
        messages: [
          {
            role: "system",
            content: `You are a friendly assistant for MyDigiCard. The user has completed creating their digital business card. Generate a congratulatory message (2-3 sentences) and tell them their digital card link will be provided shortly. Be enthusiastic and professional.`
          },
          {
            role: "user",
            content: `User has completed their digital card with business name: ${responses.businessName || 'Not provided'}`
          }
        ],
        model: "llama-3.3-70b-versatile",
        temperature: 0.7,
        max_tokens: 150,
      });

      const congratsMessage = completion.choices[0]?.message?.content || 
        "🎉 Congratulations! Your digital business card has been created successfully!";

      return `${congratsMessage}\n\n🔗 Here's your personalized digital card link: ${process.env.FRONTEND_URL}/card/${userId}\n\nYou can share this link with anyone to showcase your business! 💼✨`;
    } catch (error) {
      console.error('Groq API error:', error);
      return `🎉 Congratulations! Your digital business card has been created successfully!\n\n🔗 Here's your personalized digital card link: ${process.env.FRONTEND_URL}/card/${userId}\n\nYou can share this link with anyone to showcase your business! 💼✨`;
    }
  }

  getNextQuestion(currentIndex: number): string | null {
    if (currentIndex >= QUESTIONS.length) return null;
    return QUESTIONS[currentIndex].text;
  }

  isConversationComplete(currentIndex: number): boolean {
    return currentIndex >= QUESTIONS.length;
  }
}