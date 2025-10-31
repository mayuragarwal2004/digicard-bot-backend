import { Server as SocketIOServer } from 'socket.io';
import { PrismaClient } from '@prisma/client';
import { ChatbotService, ConversationState, QUESTIONS } from './chatbotService';

export function setupSocketHandlers(io: SocketIOServer, prisma: PrismaClient) {
  const chatbot = new ChatbotService();

  io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    socket.on('join-chat', async (phoneNumber: string) => {
      try {
        // Find or create user
        let user = await prisma.user.findUnique({
          where: { phoneNumber }
        });

        if (!user) {
          user = await prisma.user.create({
            data: { phoneNumber }
          });
        }

        // Find or create active conversation
        let conversation = await prisma.conversation.findFirst({
          where: { userId: user.id, isActive: true },
          include: { responses: true, messages: true }
        });

        if (!conversation) {
          conversation = await prisma.conversation.create({
            data: { userId: user.id },
            include: { responses: true, messages: true }
          });
        }

        socket.join(`conversation-${conversation.id}`);
        
        // Send conversation history
        const messages = await prisma.message.findMany({
          where: { conversationId: conversation.id },
          orderBy: { createdAt: 'asc' }
        });

        socket.emit('conversation-joined', {
          conversationId: conversation.id,
          userId: user.id,
          messages
        });

        // If no messages, start the conversation
        if (messages.length === 0) {
          const welcomeMessage = QUESTIONS[0].text;
          
          const botMessage = await prisma.message.create({
            data: {
              conversationId: conversation.id,
              content: welcomeMessage,
              sender: 'bot'
            }
          });

          socket.emit('new-message', botMessage);
        }

      } catch (error) {
        console.error('Error joining chat:', error);
        socket.emit('error', { message: 'Failed to join chat' });
      }
    });

    socket.on('restart-conversation', async (data: { phoneNumber: string }) => {
      try {
        const { phoneNumber } = data;
        console.log('Restarting conversation for:', phoneNumber);

        // Find user
        const user = await prisma.user.findUnique({
          where: { phoneNumber }
        });

        if (user) {
          // Mark all active conversations as inactive
          await prisma.conversation.updateMany({
            where: { 
              userId: user.id, 
              isActive: true 
            },
            data: { isActive: false }
          });

          // Delete any incomplete DigiCard
          await prisma.digiCard.deleteMany({
            where: { 
              userId: user.id,
              isComplete: false
            }
          });

          console.log('Conversation restarted successfully for:', phoneNumber);
        }

      } catch (error) {
        console.error('Error restarting conversation:', error);
        socket.emit('error', { message: 'Failed to restart conversation' });
      }
    });

    socket.on('send-message', async (data: { conversationId: string, content: string, userId: string }) => {
      try {
        const { conversationId, content, userId } = data;

        // Save user message
        const userMessage = await prisma.message.create({
          data: {
            conversationId,
            content,
            sender: 'user'
          }
        });

        // Broadcast user message
        io.to(`conversation-${conversationId}`).emit('new-message', userMessage);

        // Get conversation state
        const conversation = await prisma.conversation.findUnique({
          where: { id: conversationId },
          include: { responses: true }
        });

        if (!conversation) {
          socket.emit('error', { message: 'Conversation not found' });
          return;
        }

        const conversationState: ConversationState = {
          currentQuestion: conversation.responses.length,
          responses: conversation.responses.reduce((acc, resp) => {
            if (resp.answer) acc[resp.questionKey] = resp.answer;
            return acc;
          }, {} as Record<string, string>),
        };

        // Process user response with AI analysis
        if (conversationState.currentQuestion < QUESTIONS.length) {
          const currentQuestionData = QUESTIONS[conversationState.currentQuestion];
          
          // Analyze user response using AI
          const analysisResult = await chatbot.analyzeUserResponse(
            content, 
            currentQuestionData.key, 
            currentQuestionData.type
          );

          console.log(`AI Analysis for "${content}":`, {
            isValidResponse: analysisResult.isValidResponse,
            needsClarification: analysisResult.needsClarification,
            isSkip: analysisResult.isSkip,
            isQuestionAboutQuestion: analysisResult.isQuestionAboutQuestion,
            questionKey: currentQuestionData.key
          });

          // Handle question about question - don't save as response, just clarify
          if (analysisResult.isQuestionAboutQuestion) {
            const clarificationMessage = await chatbot.generateContextualResponse(content, conversationState, analysisResult);
            
            const botMessage = await prisma.message.create({
              data: {
                conversationId,
                content: clarificationMessage,
                sender: 'bot'
              }
            });

            setTimeout(() => {
              io.to(`conversation-${conversationId}`).emit('new-message', botMessage);
            }, 1500);
            return;
          }

          // Handle required questions that user tries to skip
          if (analysisResult.isSkip && currentQuestionData.type === 'required') {
            const encouragementMessage = await chatbot.generateContextualResponse(content, conversationState, analysisResult);
            
            const botMessage = await prisma.message.create({
              data: {
                conversationId,
                content: encouragementMessage,
                sender: 'bot'
              }
            });

            setTimeout(() => {
              io.to(`conversation-${conversationId}`).emit('new-message', botMessage);
            }, 1500);
            return;
          }

          // Handle unclear responses that need clarification
          if (analysisResult.needsClarification && !analysisResult.isSkip) {
            const clarificationMessage = await chatbot.generateContextualResponse(content, conversationState, analysisResult);
            
            const botMessage = await prisma.message.create({
              data: {
                conversationId,
                content: clarificationMessage,
                sender: 'bot'
              }
            });

            setTimeout(() => {
              io.to(`conversation-${conversationId}`).emit('new-message', botMessage);
            }, 1500);
            return;
          }

          // Handle invalid responses (even if needsClarification is not explicitly set)
          if (!analysisResult.isValidResponse && !analysisResult.isSkip) {
            const clarificationMessage = await chatbot.generateContextualResponse(content, conversationState, analysisResult);
            
            const botMessage = await prisma.message.create({
              data: {
                conversationId,
                content: clarificationMessage,
                sender: 'bot'
              }
            });

            setTimeout(() => {
              io.to(`conversation-${conversationId}`).emit('new-message', botMessage);
            }, 1500);
            return;
          }

          // Only proceed if response is valid AND doesn't need clarification
          if (analysisResult.isValidResponse && !analysisResult.needsClarification) {
            // Save the processed response
            const responseToSave = analysisResult.isSkip ? null : (analysisResult.enhancedResponse || analysisResult.sanitizedResponse || content);
            
            await prisma.conversationResponse.upsert({
              where: {
                conversationId_questionKey: {
                  conversationId,
                  questionKey: currentQuestionData.key
                }
              },
              update: {
                answer: responseToSave,
                skipped: analysisResult.isSkip
              },
              create: {
                conversationId,
                questionKey: currentQuestionData.key,
                answer: responseToSave,
                skipped: analysisResult.isSkip
              }
            });

            // Generate acknowledgment response
            const followUpMessage = await chatbot.generateContextualResponse(content, conversationState, analysisResult);
            
            const followUpBotMessage = await prisma.message.create({
              data: {
                conversationId,
                content: followUpMessage,
                sender: 'bot'
              }
            });

            setTimeout(() => {
              io.to(`conversation-${conversationId}`).emit('new-message', followUpBotMessage);
            }, 1500);

            // Move to next question after acknowledgment
            setTimeout(async () => {
              const nextQuestionIndex = conversationState.currentQuestion + 1;
              
              if (nextQuestionIndex < QUESTIONS.length) {
                const nextQuestion = QUESTIONS[nextQuestionIndex].text;
                
                const nextBotMessage = await prisma.message.create({
                  data: {
                    conversationId,
                    content: nextQuestion,
                    sender: 'bot'
                  }
                });

                io.to(`conversation-${conversationId}`).emit('new-message', nextBotMessage);

              } else {
                // Conversation complete - create digital card
                const responses = await prisma.conversationResponse.findMany({
                  where: { conversationId }
                });

                const responseMap = responses.reduce((acc: any, resp: any) => {
                  if (resp.answer) acc[resp.questionKey] = resp.answer;
                  return acc;
                }, {} as Record<string, string>);

                // Create or update digital card
                await prisma.digiCard.upsert({
                  where: { userId },
                  update: {
                    name: responseMap.name,
                    businessName: responseMap.businessName,
                    businessAddress: responseMap.businessAddress,
                    companyStartDate: responseMap.companyStartDate,
                    websiteUrl: responseMap.websiteUrl,
                    additionalPhone: responseMap.additionalPhone,
                    companyDescription: responseMap.companyDescription,
                    businessNature: responseMap.businessNature,
                    specialities: responseMap.specialities,
                    products: responseMap.products,
                    galleryImages: responseMap.galleryImages,
                    isComplete: true
                  },
                  create: {
                    userId,
                    name: responseMap.name,
                    businessName: responseMap.businessName,
                    businessAddress: responseMap.businessAddress,
                    companyStartDate: responseMap.companyStartDate,
                    websiteUrl: responseMap.websiteUrl,
                    additionalPhone: responseMap.additionalPhone,
                    companyDescription: responseMap.companyDescription,
                    businessNature: responseMap.businessNature,
                    specialities: responseMap.specialities,
                    products: responseMap.products,
                    galleryImages: responseMap.galleryImages,
                    isComplete: true
                  }
                });

                // Generate final message with link
                const finalMessage = await chatbot.generateFinalMessage(responseMap, userId);
                
                const botMessage = await prisma.message.create({
                  data: {
                    conversationId,
                    content: finalMessage,
                    sender: 'bot'
                  }
                });

                // Mark conversation as inactive
                await prisma.conversation.update({
                  where: { id: conversationId },
                  data: { isActive: false }
                });

                io.to(`conversation-${conversationId}`).emit('new-message', botMessage);
                io.to(`conversation-${conversationId}`).emit('conversation-complete', { digiCardId: userId });
              }
            }, 3000);
          } else {
            // Response is invalid or needs clarification - don't save, don't move to next question
            console.log('Response needs clarification or is invalid, staying on current question');
          }
        }

      } catch (error) {
        console.error('Error processing message:', error);
        socket.emit('error', { message: 'Failed to process message' });
      }
    });

    socket.on('disconnect', () => {
      console.log('User disconnected:', socket.id);
    });
  });
}